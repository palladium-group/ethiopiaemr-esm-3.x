import dayjs from 'dayjs';
import {
  type Encounter,
  fetchCurrentPatient,
  formatDate,
  openmrsFetch,
  restBaseUrl,
  showModal,
  showSnackbar,
  translateFrom,
  type Visit,
} from '@openmrs/esm-framework';
import type { PictConfig } from '../config-schema';
import { moduleName } from '../constants';
import { createVisitForPatient, getCurrentVisitForPatient, invalidateVisitCache } from '../triage/triage.resource';
import { launchClinicalWorkflowFormWorkspace } from '../triage/useStartVisitAndLaunchTriageForm';
import { mutatePictWorklist } from './pict.resource';

type ObsLike = {
  voided?: boolean;
  concept?: { uuid?: string };
  value?: unknown;
};

const encounterObs = (encounter: Pick<Encounter, 'obs'> | undefined): Array<ObsLike> =>
  ((encounter?.obs ?? []) as Array<ObsLike>).filter((obs) => !obs.voided);

const codedValueUuid = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : (value as { uuid?: string } | null)?.uuid;

const findObs = (encounter: Pick<Encounter, 'obs'> | undefined, conceptUuid: string) =>
  encounterObs(encounter).find((obs) => obs.concept?.uuid === conceptUuid);

/** True when a saved PICT encounter records a final HIV result (positive, negative or inconclusive). */
export function hasFinalResult(encounter: Pick<Encounter, 'obs'> | undefined, pict: PictConfig): boolean {
  const result = codedValueUuid(findObs(encounter, pict.finalResultConceptUuid)?.value);
  return [pict.positiveConceptUuid, pict.negativeConceptUuid, pict.inconclusiveConceptUuid].includes(result);
}

/** The retest date of a saved PICT encounter whose final result is inconclusive; otherwise undefined. */
export function getInconclusiveRetestDate(
  encounter: Pick<Encounter, 'obs'> | undefined,
  pict: PictConfig,
): string | undefined {
  const result = codedValueUuid(findObs(encounter, pict.finalResultConceptUuid)?.value);
  if (result !== pict.inconclusiveConceptUuid) {
    return undefined;
  }
  const retestDate = findObs(encounter, pict.retestDateConceptUuid)?.value;
  return typeof retestDate === 'string' && dayjs(retestDate).isValid() ? retestDate : undefined;
}

export function buildRetestAppointmentTimes(retestDate: string, pict: PictConfig) {
  const [hour, minute] = (pict.retestAppointmentStartTime || '08:30').split(':').map(Number);
  const start = dayjs(retestDate)
    .startOf('day')
    .hour(Number.isFinite(hour) ? hour : 8)
    .minute(Number.isFinite(minute) ? minute : 30);
  const end = start.add(pict.retestAppointmentDurationMinutes || 30, 'minute');
  const format = 'YYYY-MM-DDTHH:mm:ss.SSSZZ';
  return { startDateTime: start.format(format), endDateTime: end.format(format) };
}

interface AppointmentSummary {
  uuid: string;
  status?: string;
  startDateTime?: number | string;
  service?: { uuid?: string };
}

/** How far back to look for retest appointments the patient missed or came late for. */
const OPEN_RETEST_LOOKBACK_MONTHS = 6;

/** The patient's PICT Retest appointments that are still open (Scheduled or CheckedIn). */
async function findOpenRetestAppointments(patientUuid: string, pict: PictConfig): Promise<Array<AppointmentSummary>> {
  const { data } = await openmrsFetch<Array<AppointmentSummary>>(`${restBaseUrl}/appointments/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      patientUuid,
      startDate: dayjs().subtract(OPEN_RETEST_LOOKBACK_MONTHS, 'month').startOf('day').toISOString(),
    },
  });
  return (Array.isArray(data) ? data : []).filter(
    (appointment) =>
      appointment.service?.uuid === pict.retestAppointmentServiceUuid &&
      (appointment.status === 'Scheduled' || appointment.status === 'CheckedIn'),
  );
}

/** Marks appointments as Completed; returns how many could not be updated. */
async function completeAppointments(appointments: Array<AppointmentSummary>): Promise<number> {
  const onDate = dayjs().format('YYYY-MM-DDTHH:mm:ss.SSSZZ');
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Addis_Ababa';
  const results = await Promise.allSettled(
    appointments.map((appointment) =>
      openmrsFetch(`${restBaseUrl}/appointments/${appointment.uuid}/status-change`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { toStatus: 'Completed', onDate, timeZone },
      }),
    ),
  );
  return results.filter((result) => result.status === 'rejected').length;
}

/**
 * After the PICT form is saved:
 * - when a result is recorded, marks the patient's open PICT Retest appointments due today or earlier
 *   as Completed (the retest has been done, even if the patient came late);
 * - for an inconclusive result, books the next PICT Retest appointment unless a later one is already booked;
 * - refreshes the PICT worklist.
 */
export async function handlePictEncounterSaved({
  encounter,
  patientUuid,
  pict,
  locationUuid,
}: {
  encounter: Encounter;
  patientUuid: string;
  pict: PictConfig;
  locationUuid?: string;
}): Promise<void> {
  try {
    if (!pict.retestAppointmentServiceUuid || !hasFinalResult(encounter, pict)) {
      return;
    }

    const openAppointments = await findOpenRetestAppointments(patientUuid, pict);
    const endOfToday = dayjs().endOf('day');
    const isLater = (appointment: AppointmentSummary) =>
      Boolean(appointment.startDateTime) && dayjs(appointment.startDateTime).isAfter(endOfToday);

    const failedToComplete = await completeAppointments(
      openAppointments.filter((appointment) => !isLater(appointment)),
    );
    if (failedToComplete > 0) {
      showSnackbar({
        kind: 'warning',
        isLowContrast: true,
        title: translateFrom(moduleName, 'pictRetestCompleteFailed', 'Retest appointment not closed'),
        subtitle: translateFrom(
          moduleName,
          'pictRetestCompleteFailedDetail',
          "Mark the patient's PICT retest appointment as completed from the Appointments page.",
        ),
      });
    }

    const retestDate = getInconclusiveRetestDate(encounter, pict);
    if (!retestDate) {
      return;
    }

    const existing = openAppointments.find(isLater);
    if (existing) {
      showSnackbar({
        kind: 'info',
        isLowContrast: true,
        title: translateFrom(moduleName, 'pictRetestAlreadyBooked', 'Retest appointment already booked'),
        subtitle: translateFrom(
          moduleName,
          'pictRetestAlreadyBookedDetail',
          'The patient already has a PICT retest appointment on {{date}}. Change it from the Appointments page if needed.',
          { date: existing.startDateTime ? formatDate(new Date(existing.startDateTime), { time: false }) : '' },
        ),
      });
      return;
    }

    const { startDateTime, endDateTime } = buildRetestAppointmentTimes(retestDate, pict);
    await openmrsFetch(`${restBaseUrl}/appointment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        patientUuid,
        serviceUuid: pict.retestAppointmentServiceUuid,
        startDateTime,
        endDateTime,
        appointmentKind: 'Scheduled',
        locationUuid: (encounter.location as { uuid?: string } | undefined)?.uuid ?? locationUuid,
        providers: [],
        comments: translateFrom(moduleName, 'pictRetestAppointmentComment', 'HIV retest after an inconclusive result'),
      },
    });

    showSnackbar({
      kind: 'success',
      isLowContrast: true,
      title: translateFrom(moduleName, 'pictRetestBooked', 'Retest appointment booked'),
      subtitle: translateFrom(moduleName, 'pictRetestBookedDetail', 'PICT retest on {{date}}', {
        date: formatDate(new Date(startDateTime), { time: false }),
      }),
    });
  } catch (error) {
    showSnackbar({
      kind: 'error',
      title: translateFrom(moduleName, 'pictRetestBookingFailed', 'Retest appointment was not booked'),
      subtitle: translateFrom(
        moduleName,
        'pictRetestBookingFailedDetail',
        'Book the PICT retest from the Appointments page. {{error}}',
        { error: error instanceof Error ? error.message : '' },
      ),
    });
  } finally {
    mutatePictWorklist(pict);
  }
}

type FhirPatientLike = { name?: Array<{ text?: string; given?: Array<string>; family?: string }> };

const patientDisplayName = (patient: FhirPatientLike | undefined): string => {
  const name = patient?.name?.[0];
  return name?.text || [...(name?.given ?? []), name?.family].filter(Boolean).join(' ');
};

/** Starts a visit the same way triage does (configured visit type, at the user's location) and returns it. */
async function startVisit(patientUuid: string, visitTypeUuid: string, locationUuid: string): Promise<Visit> {
  await createVisitForPatient(patientUuid, visitTypeUuid, locationUuid);
  invalidateVisitCache(patientUuid);
  const visit = await getCurrentVisitForPatient(patientUuid);
  if (!visit) {
    throw new Error(translateFrom(moduleName, 'pictNewVisitNotFound', 'The new visit could not be found.'));
  }
  return visit;
}

/**
 * Opens the PICT form for a patient from the PICT page. Pass `encounterUuid` to edit today's PICT encounter.
 * When the patient has no active visit (e.g. a retest patient who skipped triage), asks to start one first.
 */
export async function launchPictForm({
  patientUuid,
  pict,
  encounterUuid,
  sessionLocationUuid,
  visitTypeUuid,
}: {
  patientUuid: string;
  pict: PictConfig;
  encounterUuid?: string;
  sessionLocationUuid?: string;
  /** Visit type for a visit started here; the same one triage uses. */
  visitTypeUuid?: string;
}): Promise<void> {
  try {
    const [patient, visit] = await Promise.all([
      fetchCurrentPatient(patientUuid),
      getCurrentVisitForPatient(patientUuid),
    ]);

    const openForm = (activeVisit: Visit) =>
      launchClinicalWorkflowFormWorkspace({
        patient,
        patientUuid,
        visit: activeVisit,
        formUuid: pict.formUuid,
        formName: pict.formName,
        encounterUuid,
        handlePostResponse: (encounter) =>
          handlePictEncounterSaved({ encounter, patientUuid, pict, locationUuid: sessionLocationUuid }),
      });

    if (visit) {
      openForm(visit);
      return;
    }

    if (!visitTypeUuid || !sessionLocationUuid) {
      showSnackbar({
        kind: 'warning',
        title: translateFrom(moduleName, 'pictNoActiveVisit', 'No active visit'),
        subtitle: translateFrom(
          moduleName,
          'pictNoActiveVisitDetail',
          'The patient has no active visit. Start a visit before filling the PICT form.',
        ),
      });
      return;
    }

    const dispose = showModal('pict-start-visit-modal', {
      patientName: patientDisplayName(patient as FhirPatientLike),
      closeModal: () => dispose(),
      onStartVisit: async () => {
        const newVisit = await startVisit(patientUuid, visitTypeUuid, sessionLocationUuid);
        dispose();
        openForm(newVisit);
      },
    });
  } catch (error) {
    showSnackbar({
      kind: 'error',
      title: translateFrom(moduleName, 'pictFormOpenFailed', 'Could not open the PICT form'),
      subtitle: error instanceof Error ? error.message : undefined,
    });
  }
}
