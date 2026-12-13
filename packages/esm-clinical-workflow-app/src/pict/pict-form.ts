import dayjs from 'dayjs';
import {
  type Encounter,
  fetchCurrentPatient,
  formatDate,
  openmrsFetch,
  restBaseUrl,
  showSnackbar,
  translateFrom,
} from '@openmrs/esm-framework';
import type { PictConfig } from '../config-schema';
import { moduleName } from '../constants';
import { getCurrentVisitForPatient } from '../triage/triage.resource';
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

async function findUpcomingRetestAppointment(patientUuid: string, pict: PictConfig) {
  const { data } = await openmrsFetch<Array<AppointmentSummary>>(`${restBaseUrl}/appointments/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { patientUuid, startDate: dayjs().startOf('day').toISOString() },
  });
  return (Array.isArray(data) ? data : []).find(
    (appointment) =>
      appointment.service?.uuid === pict.retestAppointmentServiceUuid &&
      (appointment.status === 'Scheduled' || appointment.status === 'CheckedIn'),
  );
}

/**
 * After the PICT form is saved: books the "PICT Retest" appointment for an inconclusive result
 * (unless one is already booked) and refreshes the PICT worklist.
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
    const retestDate = getInconclusiveRetestDate(encounter, pict);
    if (!retestDate || !pict.retestAppointmentServiceUuid) {
      return;
    }

    const existing = await findUpcomingRetestAppointment(patientUuid, pict);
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

/**
 * Opens the PICT form for a patient from the PICT page. Pass `encounterUuid` to edit today's PICT encounter.
 */
export async function launchPictForm({
  patientUuid,
  pict,
  encounterUuid,
  sessionLocationUuid,
}: {
  patientUuid: string;
  pict: PictConfig;
  encounterUuid?: string;
  sessionLocationUuid?: string;
}): Promise<void> {
  try {
    const [patient, visit] = await Promise.all([
      fetchCurrentPatient(patientUuid),
      getCurrentVisitForPatient(patientUuid),
    ]);

    if (!visit) {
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

    launchClinicalWorkflowFormWorkspace({
      patient,
      patientUuid,
      visit,
      formUuid: pict.formUuid,
      formName: pict.formName,
      encounterUuid,
      handlePostResponse: (encounter) =>
        handlePictEncounterSaved({ encounter, patientUuid, pict, locationUuid: sessionLocationUuid }),
    });
  } catch (error) {
    showSnackbar({
      kind: 'error',
      title: translateFrom(moduleName, 'pictFormOpenFailed', 'Could not open the PICT form'),
      subtitle: error instanceof Error ? error.message : undefined,
    });
  }
}
