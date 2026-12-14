import dayjs from 'dayjs';
import useSWR, { mutate } from 'swr';
import { fhirBaseUrl, openmrsFetch, restBaseUrl, useConfig } from '@openmrs/esm-framework';
import type { ClinicalWorkflowConfig, PictConfig } from '../config-schema';

/** Upper bound of rows fetched per FHIR search; one day at one PICT corner stays well below this. */
const FHIR_PAGE_SIZE = 200;
const RETEST_APPOINTMENTS_KEY = 'pict-retest-appointments';
const WORKLIST_REFRESH_MS = 30_000;

export type PictStatus = 'pending' | 'inProgress' | 'declined' | 'negative' | 'positive' | 'inconclusive';
export type PictResult = 'positive' | 'negative' | 'inconclusive';
/**
 * Why the patient is on the PICT list: found eligible at triage, not eligible but wanting a test (triage),
 * a retest appointment today, or tested at the corner without being sent (found through patient search).
 */
export type PictSource = 'eligible' | 'requested' | 'retest' | 'walkIn';

export interface PictWorklistRow {
  patientUuid: string;
  name: string;
  identifier: string;
  gender?: string;
  birthDate?: string;
  source: PictSource;
  /** Time triage sent the patient today; undefined for retest and walk-in rows. */
  triagedAt?: string;
  status: PictStatus;
  pictEncounterUuid?: string;
  retestDate?: string;
}

/* ---------- Minimal FHIR shapes used here ---------- */

interface FhirCoding {
  system?: string;
  code?: string;
}

interface FhirReference {
  reference?: string;
}

export interface FhirObservation {
  resourceType: 'Observation';
  id: string;
  code?: { coding?: Array<FhirCoding> };
  subject?: FhirReference;
  encounter?: FhirReference;
  effectiveDateTime?: string;
  issued?: string;
  valueCodeableConcept?: { coding?: Array<FhirCoding> };
  valueDateTime?: string;
}

export interface FhirPatient {
  resourceType: 'Patient';
  id: string;
  name?: Array<{ text?: string; given?: Array<string>; family?: string }>;
  identifier?: Array<{ value?: string; use?: string; type?: { coding?: Array<FhirCoding> } }>;
  gender?: string;
  birthDate?: string;
}

export interface FhirEncounter {
  resourceType: 'Encounter';
  id: string;
  subject?: FhirReference;
  period?: { start?: string };
  participant?: Array<{ individual?: FhirReference & { display?: string } }>;
}

export interface FhirBundle {
  entry?: Array<{ resource?: FhirObservation | FhirPatient | FhirEncounter | { resourceType: string; id: string } }>;
}

export interface RetestAppointment {
  uuid: string;
  status?: string;
  startDateTime?: number | string;
  service?: { uuid?: string };
  patient?: { uuid?: string; name?: string; identifier?: string; gender?: string; birthDate?: number | string };
}

/* ---------- URLs ---------- */

export function startOfTodayIso(now: Date = new Date()): string {
  return dayjs(now).startOf('day').format('YYYY-MM-DDTHH:mm:ssZ');
}

function buildCodedObservationsUrl(conceptUuid: string, answerUuid: string, fromDate: string): string {
  const params = new URLSearchParams({
    code: conceptUuid,
    'value-concept': answerUuid,
    date: `ge${fromDate}`,
    _include: 'Observation:patient',
    _count: String(FHIR_PAGE_SIZE),
  });
  return `${fhirBaseUrl}/Observation?${params.toString()}`;
}

/** Triage observations "Eligible for HIV testing" since `fromDate`, with their patients. */
export function buildEligibleObservationsUrl(pict: PictConfig, fromDate: string): string {
  return buildCodedObservationsUrl(pict.eligibilityConceptUuid, pict.eligibleAnswerConceptUuid, fromDate);
}

/** Triage observations "Want to test for HIV? Yes" since `fromDate`, with their patients. */
export function buildWantsTestObservationsUrl(pict: PictConfig, fromDate: string): string {
  return buildCodedObservationsUrl(pict.wantsTestConceptUuid, pict.wantsTestYesAnswerConceptUuid, fromDate);
}

export function buildPictEncountersUrl(pict: PictConfig, fromDate: string): string {
  const params = new URLSearchParams({
    type: pict.encounterTypeUuid,
    date: `ge${fromDate}`,
    _include: 'Encounter:patient',
    _revinclude: 'Observation:encounter',
    _count: String(FHIR_PAGE_SIZE),
  });
  return `${fhirBaseUrl}/Encounter?${params.toString()}`;
}

/** All PICT encounters of one patient, newest first. */
export function buildPatientPictEncountersUrl(pict: PictConfig, patientUuid: string): string {
  const params = new URLSearchParams({
    patient: patientUuid,
    type: pict.encounterTypeUuid,
    _sort: '-date',
    _revinclude: 'Observation:encounter',
    _count: String(FHIR_PAGE_SIZE),
  });
  return `${fhirBaseUrl}/Encounter?${params.toString()}`;
}

/** The patient's triage answers that send them to the PICT corner (eligible, or wanting a test), any date. */
export function buildPatientTriageReferralsUrl(pict: PictConfig, patientUuid: string): string {
  const params = new URLSearchParams({
    patient: patientUuid,
    code: [pict.eligibilityConceptUuid, pict.wantsTestConceptUuid].join(','),
    _sort: '-date',
    _count: String(FHIR_PAGE_SIZE),
  });
  return `${fhirBaseUrl}/Observation?${params.toString()}`;
}

/* ---------- Pure helpers ---------- */

const referenceId = (ref?: FhirReference) => ref?.reference?.split('/').pop();

/** OpenMRS FHIR puts the concept uuid in a coding without a system. */
export const hasConcept = (codings: Array<FhirCoding> | undefined, conceptUuid: string) =>
  Boolean(codings?.some((coding) => !coding.system && coding.code === conceptUuid));

export const resourcesOfType = <T extends { resourceType: string }>(
  bundle: FhirBundle | undefined,
  type: string,
): Array<T> =>
  (bundle?.entry ?? []).map((entry) => entry.resource).filter((r) => r?.resourceType === type) as unknown as Array<T>;

function patientName(patient?: FhirPatient): string {
  const name = patient?.name?.[0];
  if (!name) {
    return '';
  }
  return name.text || [...(name.given ?? []), name.family].filter(Boolean).join(' ');
}

function patientIdentifier(patient: FhirPatient | undefined, preferredTypeUuid?: string): string {
  const identifiers = patient?.identifier ?? [];
  const preferred = preferredTypeUuid
    ? identifiers.find((id) => id.type?.coding?.some((coding) => coding.code === preferredTypeUuid))
    : undefined;
  return (preferred ?? identifiers.find((id) => id.use === 'official') ?? identifiers[0])?.value ?? '';
}

function resultFromCodings(pict: PictConfig, codings?: Array<FhirCoding>): PictResult | undefined {
  if (hasConcept(codings, pict.positiveConceptUuid)) {
    return 'positive';
  }
  if (hasConcept(codings, pict.negativeConceptUuid)) {
    return 'negative';
  }
  if (hasConcept(codings, pict.inconclusiveConceptUuid)) {
    return 'inconclusive';
  }
  return undefined;
}

interface PictEncounterSummary {
  encounterUuid: string;
  startedAt?: string;
  status: Exclude<PictStatus, 'pending'>;
  retestDate?: string;
}

/** Reads the status of one PICT encounter from its observations. */
export function summarizePictEncounter(
  pict: PictConfig,
  encounter: FhirEncounter,
  observations: Array<FhirObservation>,
): PictEncounterSummary {
  const find = (conceptUuid: string) => observations.find((obs) => hasConcept(obs.code?.coding, conceptUuid));

  const finalResult = resultFromCodings(pict, find(pict.finalResultConceptUuid)?.valueCodeableConcept?.coding);
  const declined = hasConcept(
    find(pict.consentConceptUuid)?.valueCodeableConcept?.coding,
    pict.consentDeclinedAnswerConceptUuid,
  );

  return {
    encounterUuid: encounter.id,
    startedAt: encounter.period?.start,
    status: finalResult ?? (declined ? 'declined' : 'inProgress'),
    retestDate: find(pict.retestDateConceptUuid)?.valueDateTime,
  };
}

export interface PatientPictHistoryEntry {
  encounterUuid: string;
  date?: string;
  status: Exclude<PictStatus, 'pending'>;
  retestDate?: string;
  provider?: string;
}

/** One entry per PICT encounter of the patient, newest first. */
export function buildPatientPictHistory(pict: PictConfig, bundle?: FhirBundle): Array<PatientPictHistoryEntry> {
  const observations = resourcesOfType<FhirObservation>(bundle, 'Observation');
  return resourcesOfType<FhirEncounter>(bundle, 'Encounter')
    .map((encounter) => {
      const summary = summarizePictEncounter(
        pict,
        encounter,
        observations.filter((obs) => referenceId(obs.encounter) === encounter.id),
      );
      return {
        encounterUuid: summary.encounterUuid,
        date: summary.startedAt,
        status: summary.status,
        retestDate: summary.retestDate,
        provider: encounter.participant?.[0]?.individual?.display,
      };
    })
    .sort((a, b) => dayjs(b.date ?? 0).valueOf() - dayjs(a.date ?? 0).valueOf());
}

const isLater = (a?: string, b?: string) => dayjs(a ?? 0).isAfter(dayjs(b ?? 0));

/**
 * Builds the PICT worklist for today:
 * - patients triage found eligible, or not eligible but wanting a test;
 * - patients with a PICT retest appointment;
 * - patients tested at the corner without being sent (walk-ins), so their form can still be edited;
 * each with the status of their latest PICT encounter today.
 */
export function buildPictWorklist({
  pict,
  eligibleBundle,
  wantsTestBundle,
  pictEncountersBundle,
  retestAppointments,
  mrnIdentifierTypeUuid,
}: {
  pict: PictConfig;
  eligibleBundle?: FhirBundle;
  wantsTestBundle?: FhirBundle;
  pictEncountersBundle?: FhirBundle;
  retestAppointments?: Array<RetestAppointment>;
  mrnIdentifierTypeUuid?: string;
}): Array<PictWorklistRow> {
  const rows = new Map<string, PictWorklistRow>();

  const patients = new Map(
    [eligibleBundle, wantsTestBundle, pictEncountersBundle]
      .flatMap((bundle) => resourcesOfType<FhirPatient>(bundle, 'Patient'))
      .map((patient) => [patient.id, patient]),
  );

  const rowFromPatient = (patientUuid: string, source: PictSource): PictWorklistRow => {
    const patient = patients.get(patientUuid);
    return {
      patientUuid,
      name: patientName(patient),
      identifier: patientIdentifier(patient, mrnIdentifierTypeUuid),
      gender: patient?.gender,
      birthDate: patient?.birthDate,
      source,
      status: 'pending',
    };
  };

  // Eligible first, so a patient with both answers today is shown as eligible.
  const triageSources: Array<[FhirBundle | undefined, PictSource]> = [
    [eligibleBundle, 'eligible'],
    [wantsTestBundle, 'requested'],
  ];
  for (const [bundle, source] of triageSources) {
    for (const obs of resourcesOfType<FhirObservation>(bundle, 'Observation')) {
      const patientUuid = referenceId(obs.subject);
      if (!patientUuid) {
        continue;
      }
      const triagedAt = obs.effectiveDateTime ?? obs.issued;
      const existing = rows.get(patientUuid);
      if (existing) {
        if (existing.source === source && isLater(triagedAt, existing.triagedAt)) {
          existing.triagedAt = triagedAt;
        }
        continue;
      }
      rows.set(patientUuid, { ...rowFromPatient(patientUuid, source), triagedAt });
    }
  }

  for (const appointment of retestAppointments ?? []) {
    const patientUuid = appointment.patient?.uuid;
    if (
      !patientUuid ||
      appointment.service?.uuid !== pict.retestAppointmentServiceUuid ||
      appointment.status === 'Cancelled'
    ) {
      continue;
    }
    if (rows.has(patientUuid)) {
      continue;
    }
    const birthDate = appointment.patient?.birthDate;
    rows.set(patientUuid, {
      patientUuid,
      name: appointment.patient?.name ?? '',
      identifier: appointment.patient?.identifier ?? '',
      gender: appointment.patient?.gender,
      birthDate: birthDate == null ? undefined : dayjs(birthDate).format('YYYY-MM-DD'),
      source: 'retest',
      status: 'pending',
    });
  }

  const observationsByEncounter = new Map<string, Array<FhirObservation>>();
  for (const obs of resourcesOfType<FhirObservation>(pictEncountersBundle, 'Observation')) {
    const encounterUuid = referenceId(obs.encounter);
    if (encounterUuid) {
      observationsByEncounter.set(encounterUuid, [...(observationsByEncounter.get(encounterUuid) ?? []), obs]);
    }
  }

  const latestByPatient = new Map<string, PictEncounterSummary>();
  for (const encounter of resourcesOfType<FhirEncounter>(pictEncountersBundle, 'Encounter')) {
    const patientUuid = referenceId(encounter.subject);
    if (!patientUuid) {
      continue;
    }
    if (!rows.has(patientUuid)) {
      rows.set(patientUuid, rowFromPatient(patientUuid, 'walkIn'));
    }
    const summary = summarizePictEncounter(pict, encounter, observationsByEncounter.get(encounter.id) ?? []);
    const current = latestByPatient.get(patientUuid);
    if (!current || isLater(summary.startedAt, current.startedAt)) {
      latestByPatient.set(patientUuid, summary);
    }
  }

  for (const [patientUuid, summary] of latestByPatient) {
    const row = rows.get(patientUuid);
    row.status = summary.status;
    row.pictEncounterUuid = summary.encounterUuid;
    row.retestDate = summary.retestDate;
  }

  // Patients still waiting first, then most recently triaged first.
  return [...rows.values()].sort((a, b) => {
    if ((a.status === 'pending') !== (b.status === 'pending')) {
      return a.status === 'pending' ? -1 : 1;
    }
    return dayjs(b.triagedAt ?? 0).valueOf() - dayjs(a.triagedAt ?? 0).valueOf();
  });
}

/* ---------- Data fetching ---------- */

async function fetchTodaysAppointments([, fromDate]: [string, string]): Promise<Array<RetestAppointment>> {
  const { data } = await openmrsFetch<Array<RetestAppointment>>(`${restBaseUrl}/appointments/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      startDate: dayjs(fromDate).toISOString(),
      endDate: dayjs(fromDate).endOf('day').toISOString(),
    },
  });
  return Array.isArray(data) ? data : [];
}

const fetchBundle = async (url: string) => (await openmrsFetch<FhirBundle>(url)).data;

export function usePictWorklist() {
  const { pict, mrnIdentifierTypeUuid } = useConfig<ClinicalWorkflowConfig>();
  const fromDate = startOfTodayIso();

  // Triage keeps adding patients while the PICT page is open, so poll.
  const options = { refreshInterval: WORKLIST_REFRESH_MS };
  const eligible = useSWR(buildEligibleObservationsUrl(pict, fromDate), fetchBundle, options);
  const wantsTest = useSWR(buildWantsTestObservationsUrl(pict, fromDate), fetchBundle, options);
  const encounters = useSWR(buildPictEncountersUrl(pict, fromDate), fetchBundle, options);
  const appointments = useSWR<Array<RetestAppointment>>(
    [RETEST_APPOINTMENTS_KEY, fromDate],
    fetchTodaysAppointments,
    options,
  );

  const rows = buildPictWorklist({
    pict,
    eligibleBundle: eligible.data,
    wantsTestBundle: wantsTest.data,
    pictEncountersBundle: encounters.data,
    retestAppointments: appointments.data,
    mrnIdentifierTypeUuid,
  });

  return {
    rows,
    isLoading: eligible.isLoading || wantsTest.isLoading || encounters.isLoading || appointments.isLoading,
    // A failed appointment search only hides retest-only rows; the list is still usable.
    error: eligible.error ?? wantsTest.error ?? encounters.error,
    appointmentsError: appointments.error,
  };
}

export function usePatientPictHistory(patientUuid?: string) {
  const { pict } = useConfig<ClinicalWorkflowConfig>();
  const { data, error, isLoading, isValidating } = useSWR(
    patientUuid ? buildPatientPictEncountersUrl(pict, patientUuid) : null,
    fetchBundle,
  );
  return { history: buildPatientPictHistory(pict, data), error, isLoading, isValidating };
}

/** Refreshes every request behind the PICT worklist (and the PICT card in the patient chart). */
export function mutatePictWorklist(pict: PictConfig) {
  return mutate(
    (key) =>
      (typeof key === 'string' &&
        key.startsWith(fhirBaseUrl) &&
        [pict.encounterTypeUuid, pict.eligibilityConceptUuid, pict.wantsTestConceptUuid].some((uuid) =>
          key.includes(uuid),
        )) ||
      (Array.isArray(key) && key[0] === RETEST_APPOINTMENTS_KEY),
  );
}
