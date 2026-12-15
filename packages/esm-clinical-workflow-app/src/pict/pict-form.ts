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
import {
  buildPatientPictEncountersUrl,
  buildPatientPictHistory,
  buildPatientTriageReferralsUrl,
  type FhirBundle,
  type FhirObservation,
  hasConcept,
  mutatePictWorklist,
  type PatientPictHistoryEntry,
  resourcesOfType,
} from './pict.resource';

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

/** Changes the status of appointments (e.g. to Completed or Missed); returns how many could not be updated. */
async function changeAppointmentStatus(
  appointments: Array<AppointmentSummary>,
  toStatus: 'Completed' | 'Missed',
): Promise<number> {
  const onDate = dayjs().format('YYYY-MM-DDTHH:mm:ss.SSSZZ');
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Addis_Ababa';
  const results = await Promise.allSettled(
    appointments.map((appointment) =>
      openmrsFetch(`${restBaseUrl}/appointments/${appointment.uuid}/status-change`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { toStatus, onDate, timeZone },
      }),
    ),
  );
  return results.filter((result) => result.status === 'rejected').length;
}

/**
 * Answer of "HIV test done on the same day" for a test done at `testedAt`:
 * - looks at the triage answers that sent the patient to PICT (eligible, or wanting a test), on or before the
 *   test day and after the patient's previous PICT test, so an old referral already answered by a test is ignored;
 * - Yes when the latest of them is on the test day, No when it is on an earlier day;
 * - undefined when triage did not send the patient (e.g. tested on request at the corner, or a retest).
 */
export function decideSameDayTest({
  pict,
  testedAt,
  triageReferrals,
  previousTests,
}: {
  pict: PictConfig;
  testedAt: string;
  triageReferrals: Array<FhirObservation>;
  previousTests: Array<Pick<PatientPictHistoryEntry, 'date'>>;
}): string | undefined {
  const testDay = dayjs(testedAt);
  const lastPreviousTest = previousTests
    .map((test) => dayjs(test.date))
    .filter((date) => date.isValid() && date.isBefore(testDay))
    .sort((a, b) => b.valueOf() - a.valueOf())[0];

  const referralDates = triageReferrals
    .filter(
      (obs) =>
        (hasConcept(obs.code?.coding, pict.eligibilityConceptUuid) &&
          hasConcept(obs.valueCodeableConcept?.coding, pict.eligibleAnswerConceptUuid)) ||
        (hasConcept(obs.code?.coding, pict.wantsTestConceptUuid) &&
          hasConcept(obs.valueCodeableConcept?.coding, pict.wantsTestYesAnswerConceptUuid)),
    )
    .map((obs) => dayjs(obs.effectiveDateTime ?? obs.issued))
    .filter(
      (date) =>
        date.isValid() && !date.isAfter(testDay.endOf('day')) && (!lastPreviousTest || date.isAfter(lastPreviousTest)),
    )
    .sort((a, b) => b.valueOf() - a.valueOf());

  if (referralDates.length === 0) {
    return undefined;
  }
  return referralDates[0].isSame(testDay, 'day') ? pict.sameDayYesAnswerConceptUuid : pict.sameDayNoAnswerConceptUuid;
}

const fetchBundle = async (url: string) => (await openmrsFetch<FhirBundle>(url)).data;

/** Saves "HIV test done on the same day" on a PICT encounter that has a result, unless it is already there. */
async function recordSameDayTest(encounter: Encounter, patientUuid: string, pict: PictConfig): Promise<void> {
  if (!pict.sameDayTestConceptUuid || findObs(encounter, pict.sameDayTestConceptUuid)) {
    return;
  }
  const testedAt = encounter.encounterDatetime ?? dayjs().toISOString();
  const [referrals, pictEncounters] = await Promise.all([
    fetchBundle(buildPatientTriageReferralsUrl(pict, patientUuid)),
    fetchBundle(buildPatientPictEncountersUrl(pict, patientUuid)),
  ]);
  const previousTests = buildPatientPictHistory(pict, pictEncounters).filter(
    (entry) =>
      entry.encounterUuid !== encounter.uuid && ['positive', 'negative', 'inconclusive'].includes(entry.status),
  );
  const answer = decideSameDayTest({
    pict,
    testedAt,
    triageReferrals: resourcesOfType<FhirObservation>(referrals, 'Observation'),
    previousTests,
  });
  if (!answer) {
    return;
  }
  await openmrsFetch(`${restBaseUrl}/obs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      person: patientUuid,
      encounter: encounter.uuid,
      concept: pict.sameDayTestConceptUuid,
      value: answer,
      obsDatetime: testedAt,
    },
  });
}

const isSameDay = (a?: string | number, b?: string | number) =>
  a != null && b != null && dayjs(a).isSame(dayjs(b), 'day');

const appointmentDate = (appointment: AppointmentSummary) =>
  appointment.startDateTime ? formatDate(new Date(appointment.startDateTime), { time: false }) : '';

/**
 * After the PICT form is saved:
 * - when a result is recorded, saves whether the test was done on the day triage sent the patient;
 * - when a test is newly recorded (first save, or an edit that adds the first result), marks the latest open
 *   PICT Retest appointment due today or earlier as Completed (even if the patient came late) and older due ones
 *   as Missed;
 * - when the result is newly inconclusive or its retest date changed, books a PICT Retest appointment on the retest
 *   date unless one is already booked on that date;
 * - an edit that changes nothing about the result or retest date (e.g. a note) leaves appointments untouched;
 * - when an edited encounter cannot be read back, warns staff to check the retest appointment instead;
 * - refreshes the PICT worklist.
 *
 * @param previousEncounter the encounter as it was before an edit; undefined for a new encounter.
 */
export async function handlePictEncounterSaved({
  encounter: savedEncounter,
  previousEncounter,
  patientUuid,
  pict,
  locationUuid,
}: {
  encounter: Encounter;
  previousEncounter?: Pick<Encounter, 'obs'>;
  patientUuid: string;
  pict: PictConfig;
  locationUuid?: string;
}): Promise<void> {
  // After an edit the form engine passes only the observations that changed, so read the whole encounter back.
  let encounter: Encounter;
  try {
    encounter = { ...savedEncounter, obs: (await fetchEncounterObs(savedEncounter.uuid)).obs };
  } catch {
    if (previousEncounter !== undefined) {
      // Without the whole edited encounter the retest appointment cannot be kept in step; ask staff to check it.
      showSnackbar({
        kind: 'warning',
        isLowContrast: true,
        title: translateFrom(moduleName, 'pictRetestNotChecked', 'Check the retest appointment'),
        subtitle: translateFrom(
          moduleName,
          'pictRetestNotCheckedDetail',
          "The form is saved, but the PICT retest appointment could not be updated. Check the patient's PICT retest appointment on the Appointments page.",
        ),
      });
      mutatePictWorklist(pict);
      return;
    }
    // A first save already returns every observation.
    encounter = savedEncounter;
  }

  if (!hasFinalResult(encounter, pict)) {
    mutatePictWorklist(pict);
    return;
  }

  try {
    await recordSameDayTest(encounter, patientUuid, pict);
  } catch {
    showSnackbar({
      kind: 'warning',
      isLowContrast: true,
      title: translateFrom(moduleName, 'pictSameDayNotSaved', 'Same-day testing not recorded'),
      subtitle: translateFrom(
        moduleName,
        'pictSameDayNotSavedDetail',
        'The result is saved, but whether the test was done on the triage day could not be recorded.',
      ),
    });
  }

  const isEdit = previousEncounter !== undefined;
  const isNewTest = !isEdit || !hasFinalResult(previousEncounter, pict);
  const retestDate = getInconclusiveRetestDate(encounter, pict);
  const previousRetestDate = isEdit ? getInconclusiveRetestDate(previousEncounter, pict) : undefined;
  const needsRetestBooking = Boolean(retestDate) && (isNewTest || !isSameDay(retestDate, previousRetestDate));
  const previousRetestDropped = Boolean(previousRetestDate) && !isSameDay(retestDate, previousRetestDate);

  try {
    if (!pict.retestAppointmentServiceUuid || (!isNewTest && !needsRetestBooking && !previousRetestDropped)) {
      return;
    }

    const openAppointments = await findOpenRetestAppointments(patientUuid, pict);

    if (isNewTest) {
      // The test answers the latest retest that is due (the patient may have come late); older due retests were
      // not attended, so they are marked Missed rather than Completed.
      const endOfToday = dayjs().endOf('day');
      const [attended, ...missed] = openAppointments
        .filter((appointment) => !appointment.startDateTime || !dayjs(appointment.startDateTime).isAfter(endOfToday))
        .sort((a, b) => dayjs(b.startDateTime ?? 0).valueOf() - dayjs(a.startDateTime ?? 0).valueOf());
      const failedToUpdate =
        (attended ? await changeAppointmentStatus([attended], 'Completed') : 0) +
        (await changeAppointmentStatus(missed, 'Missed'));
      if (failedToUpdate > 0) {
        showSnackbar({
          kind: 'warning',
          isLowContrast: true,
          title: translateFrom(moduleName, 'pictRetestCompleteFailed', 'Retest appointment not closed'),
          subtitle: translateFrom(
            moduleName,
            'pictRetestCompleteFailedDetail',
            "Update the patient's PICT retest appointments from the Appointments page.",
          ),
        });
      }
    }

    // An edit moved or removed the retest: the appointment booked for the old date is left for the user to change.
    const outdated = previousRetestDropped
      ? openAppointments.find((appointment) => isSameDay(appointment.startDateTime, previousRetestDate))
      : undefined;
    if (outdated) {
      showSnackbar({
        kind: 'warning',
        isLowContrast: true,
        title: translateFrom(moduleName, 'pictRetestOutdated', 'Check the old retest appointment'),
        subtitle: translateFrom(
          moduleName,
          'pictRetestOutdatedDetail',
          'The PICT retest appointment on {{date}} no longer matches the form. Cancel or change it from the Appointments page.',
          { date: appointmentDate(outdated) },
        ),
      });
    }

    if (!needsRetestBooking) {
      return;
    }

    const sameDate = openAppointments.find((appointment) => isSameDay(appointment.startDateTime, retestDate));
    if (sameDate) {
      showSnackbar({
        kind: 'info',
        isLowContrast: true,
        title: translateFrom(moduleName, 'pictRetestAlreadyBooked', 'Retest appointment already booked'),
        subtitle: translateFrom(
          moduleName,
          'pictRetestAlreadyBookedDetail',
          'The patient already has a PICT retest appointment on {{date}}. Change it from the Appointments page if needed.',
          { date: appointmentDate(sameDate) },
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

/** The observations of a saved encounter, to compare an edit against what was there before. */
async function fetchEncounterObs(encounterUuid: string): Promise<Pick<Encounter, 'obs'>> {
  const { data } = await openmrsFetch<Pick<Encounter, 'obs'>>(
    `${restBaseUrl}/encounter/${encounterUuid}?v=custom:(uuid,obs:(uuid,voided,concept:(uuid),value))`,
  );
  return { obs: data?.obs ?? [] };
}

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
    const [patient, visit, previousEncounter] = await Promise.all([
      fetchCurrentPatient(patientUuid),
      getCurrentVisitForPatient(patientUuid),
      encounterUuid ? fetchEncounterObs(encounterUuid) : Promise.resolve(undefined),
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
          handlePictEncounterSaved({
            encounter,
            previousEncounter,
            patientUuid,
            pict,
            locationUuid: sessionLocationUuid,
          }),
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
