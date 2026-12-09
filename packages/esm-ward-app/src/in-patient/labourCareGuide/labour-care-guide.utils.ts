import { LCG_ADMISSION_LABOUR_ONSET_CONCEPT_UUID } from './constants/admission-form.constants';
import { LCG_LABOUR_ADMISSION_FOLLOW_UP_MARKER_CONCEPTS } from './constants/labour-admission-follow-up.constants';
import { formatMinutesToHHMM, parseHHMMToMinutes } from './time-slot-utils';
import { LCG_TIME_INCREMENT_MINUTES, PARTOGRAPHY_CONCEPTS, URINE_TEST_TIME_SLOT_CONCEPT } from './types';

export const activeFirstStageHours = Array.from({ length: 12 }, (_, index) => index + 1);
export const secondStageHours = Array.from({ length: 3 }, (_, index) => index + 1);

export const calculateAgeFromBirthDate = (birthDate?: string) => {
  if (!birthDate) {
    return '';
  }

  const parsedBirthDate = new Date(birthDate);
  if (Number.isNaN(parsedBirthDate.getTime())) {
    return '';
  }

  const today = new Date();
  let age = today.getFullYear() - parsedBirthDate.getFullYear();
  const monthDiff = today.getMonth() - parsedBirthDate.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < parsedBirthDate.getDate())) {
    age -= 1;
  }

  return String(Math.max(age, 0));
};

export const isEncounterAfterSessionReset = (
  encounterDatetime: string | undefined,
  sessionResetAfterMs: number | null | undefined,
) => {
  if (!sessionResetAfterMs) {
    return true;
  }

  if (!encounterDatetime) {
    return false;
  }

  const encounterTimeMs = new Date(encounterDatetime).getTime();
  return Number.isFinite(encounterTimeMs) && encounterTimeMs > sessionResetAfterMs;
};

export const readObsValue = (obs: any) => {
  const value = obs?.value;

  if (value && typeof value === 'object') {
    if ('display' in value && typeof value.display === 'string') {
      return value.display;
    }

    if ('uuid' in value && typeof value.uuid === 'string') {
      return value.uuid;
    }
  }

  return value != null ? String(value) : '';
};

export const getEncounterObsValue = (encounter: any, conceptUuid: string) => {
  const found = encounter?.obs?.find((obs: any) => obs.concept?.uuid === conceptUuid);
  return found ? readObsValue(found) : '';
};

export const getLabourContractionObsFromEncounter = (encounter: any) => {
  const countConceptUuid = PARTOGRAPHY_CONCEPTS['contraction-count'];
  const durationConceptUuid = PARTOGRAPHY_CONCEPTS['uterine-contraction-duration'];

  if (countConceptUuid !== durationConceptUuid) {
    return {
      contractionsPer10Mins: getEncounterObsValue(encounter, countConceptUuid),
      durationOfContractions: getEncounterObsValue(encounter, durationConceptUuid),
    };
  }

  const legacyValues = (encounter?.obs ?? [])
    .filter((obs: any) => obs.concept?.uuid === countConceptUuid)
    .map((obs: any) => readObsValue(obs));

  return {
    contractionsPer10Mins: legacyValues[0] ?? '',
    durationOfContractions: legacyValues[1] ?? '',
  };
};

export const getEncounterObsNumber = (encounter: any, conceptUuid: string) => {
  const value = getEncounterObsValue(encounter, conceptUuid);
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : 0;
};

export const getEncounterRecordedTime = (encounter: any) => {
  const explicitTimeObs = encounter?.obs?.find(
    (obs: any) =>
      (obs.concept?.uuid === '160632AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' ||
        obs.concept?.uuid === PARTOGRAPHY_CONCEPTS['pulse-time-slot'] ||
        obs.concept?.uuid === PARTOGRAPHY_CONCEPTS['time-slot'] ||
        obs.concept?.uuid === URINE_TEST_TIME_SLOT_CONCEPT) &&
      typeof obs.value === 'string' &&
      (obs.value.startsWith('Time:') || /^\d{1,2}:\d{2}$/.test(obs.value)),
  );

  if (explicitTimeObs?.value) {
    const match = String(explicitTimeObs.value).match(/Time:\s*(.+)/);
    if (match) {
      return match[1].trim();
    }

    if (/^\d{1,2}:\d{2}$/.test(String(explicitTimeObs.value).trim())) {
      return String(explicitTimeObs.value).trim();
    }
  }

  const encounterDate = new Date(encounter?.encounterDatetime);
  if (Number.isNaN(encounterDate.getTime())) {
    return '';
  }

  return encounterDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
};

export const parseLcgEntryTimeString = (raw: unknown): string => {
  if (raw === null || raw === undefined) {
    return '';
  }

  const text = String(raw).trim();
  if (!text) {
    return '';
  }

  const timeMatch = text.match(/Time:\s*([0-9]{1,2}:[0-9]{2})/i);
  if (timeMatch) {
    return timeMatch[1];
  }

  if (/^([01]?\d|2[0-3]):[0-5]\d$/.test(text)) {
    return text;
  }

  return '';
};

export const resolveEntryTimeMs = (entry: { encounterDatetime?: string; time?: string }) => {
  const encounterDate = new Date(entry.encounterDatetime ?? Date.now());
  const resolvedTime = parseLcgEntryTimeString(entry.time);

  if (!resolvedTime) {
    const fallbackTime = encounterDate.getTime();
    return Number.isFinite(fallbackTime) ? fallbackTime : null;
  }

  const [hours, minutes] = resolvedTime.split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) {
    const fallbackTime = encounterDate.getTime();
    return Number.isFinite(fallbackTime) ? fallbackTime : null;
  }

  const entryDate = new Date(encounterDate);
  entryDate.setHours(hours, minutes, 0, 0);
  const entryTimeMs = entryDate.getTime();

  return Number.isFinite(entryTimeMs) ? entryTimeMs : null;
};

/** Alert lifecycle timestamp: max(slot time, recorded encounter time) for same-hour re-entry. */
export const resolveAlertCreatedTimeMs = (entry: { encounterDatetime?: string; time?: string }) => {
  const slotTimeMs = resolveEntryTimeMs(entry);
  if (!entry.encounterDatetime) {
    return slotTimeMs;
  }

  const recordedTimeMs = new Date(entry.encounterDatetime).getTime();
  if (!Number.isFinite(recordedTimeMs)) {
    return slotTimeMs;
  }

  if (slotTimeMs === null) {
    return recordedTimeMs;
  }

  return Math.max(slotTimeMs, recordedTimeMs);
};

export const parseCervicalDilationValue = (value: string) => {
  const normalizedValue = String(value ?? '').trim();
  if (!normalizedValue) {
    return null;
  }

  const numericValue = Number(normalizedValue);
  if (Number.isFinite(numericValue)) {
    if (numericValue <= 0) {
      return null;
    }
    return numericValue;
  }

  const match = normalizedValue.match(/\d+(?:\.\d+)?/);
  if (!match) {
    return null;
  }

  const parsed = Number(match[0]);
  return parsed > 0 ? parsed : null;
};

export const DESCENT_STATION_FRACTION_OPTIONS = ['0/5', '1/5', '2/5', '3/5', '4/5', '5/5'] as const;

export const parseDescentOfHeadValue = (value: string) => {
  const trimmedValue = String(value ?? '').trim();
  if (!trimmedValue) {
    return null;
  }

  const numericValue = Number(trimmedValue);
  if (Number.isFinite(numericValue) && numericValue >= 0 && numericValue <= 5) {
    return numericValue;
  }

  const match = trimmedValue.match(/([0-5])\s*\/\s*5/);
  return match ? Number(match[1]) : null;
};

/** True when Labour Ward Admission Notes document full dilatation (10 cm). */
export const isAdmittedAtSecondStage = (cervicalDilatation: number | string | '' | null | undefined) =>
  Number(cervicalDilatation) === 10;

/** Admission Details encounters also store cervix; exclude them from labour-progress history. */
export const isLcgAdmissionDetailsEncounter = (encounter: any) =>
  Boolean(encounter?.obs?.some((obs: any) => obs?.concept?.uuid === LCG_ADMISSION_LABOUR_ONSET_CONCEPT_UUID));

const LABOUR_ADMISSION_FOLLOW_UP_MARKER_CONCEPTS = new Set<string>(LCG_LABOUR_ADMISSION_FOLLOW_UP_MARKER_CONCEPTS);

/** Labour Admission follow-up DVE encounters (used to enrich baby/labour-progress graphs). */
export const isLabourAdmissionFollowUpEncounter = (encounter: any) =>
  Boolean(encounter?.obs?.some((obs: any) => LABOUR_ADMISSION_FOLLOW_UP_MARKER_CONCEPTS.has(obs?.concept?.uuid)));

/**
 * Admission Details encounters also store cervix for the gate; keep them out of labour-progress history.
 * Follow-up DVE encounters are intentionally included so moulding/caput/cervix/station appear on the chart.
 */
export const shouldExcludeFromLabourProgressCervixHistory = (encounter: any) =>
  isLcgAdmissionDetailsEncounter(encounter);

/** Map DVE fetal station (-5..+5) onto LCG descent-of-head fifths (0..5). */
export const mapFetalStationToDescentOfHead = (value: string | number | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const station = Number(value);
  if (!Number.isFinite(station)) {
    return null;
  }
  return Math.max(0, Math.min(5, Math.round(station + 5)));
};

export const getEncounterObsValueByConceptUuids = (encounter: any, conceptUuids: ReadonlyArray<string>): string => {
  const observations = Array.isArray(encounter?.obs) ? encounter.obs : [];
  const conceptSet = new Set(conceptUuids);
  const found = observations.find((obs: any) => conceptSet.has(obs?.concept?.uuid));
  if (!found) {
    return '';
  }
  if (found.value === null || found.value === undefined) {
    return '';
  }
  if (typeof found.value === 'object') {
    return String(found.value.uuid || found.value.display || '');
  }
  return String(found.value);
};

/**
 * Follow-up DVE points recorded before the LCG timer often share the same clock bucket and
 * collapse onto hour-0. Remap them onto the LCG grid so the latest point lands on `baseTime`
 * and earlier points keep their relative hour spacing (5 cm → 6 cm progression stays visible).
 */
export const alignPreBaseTimeEntriesToTimeline = <T extends { time?: string; encounterDatetime?: string }>(
  entries: T[],
  baseTime: string | null | undefined,
  slotIntervalMinutes = LCG_TIME_INCREMENT_MINUTES,
): T[] => {
  if (!baseTime || entries.length === 0) {
    return entries;
  }

  const baseMinutes = parseHHMMToMinutes(baseTime);
  if (baseMinutes === null) {
    return entries;
  }

  const isAtOrBeforeBase = (time: string | undefined) => {
    const minutes = parseHHMMToMinutes(String(time ?? ''));
    if (minutes === null) {
      return true;
    }
    // Same-day times at/before base, or values that wrap far ahead (treated as previous day).
    let relative = minutes - baseMinutes;
    if (relative < 0) {
      relative += 24 * 60;
    }
    return minutes <= baseMinutes || relative > 12 * 60;
  };

  const historical = entries
    .map((entry, index) => ({ entry, index, encounterMs: new Date(entry.encounterDatetime ?? 0).getTime() }))
    .filter(({ entry }) => isAtOrBeforeBase(entry.time))
    .sort((left, right) => {
      if (left.encounterMs !== right.encounterMs) {
        return left.encounterMs - right.encounterMs;
      }
      return left.index - right.index;
    });

  if (historical.length === 0) {
    return entries;
  }

  const remappedTimes = new Map<T, string>();
  const latestMs = historical[historical.length - 1].encounterMs;

  historical.forEach(({ entry, encounterMs }) => {
    const deltaMinutes = Number.isFinite(latestMs) && Number.isFinite(encounterMs) ? encounterMs - latestMs : 0;
    const slotOffset = Math.round(deltaMinutes / (slotIntervalMinutes * 60_000));
    remappedTimes.set(entry, formatMinutesToHHMM(baseMinutes + slotOffset * slotIntervalMinutes));
  });

  return entries.map((entry) => {
    const nextTime = remappedTimes.get(entry);
    if (!nextTime || entry.time === nextTime) {
      return entry;
    }
    return { ...entry, time: nextTime };
  });
};

export const parseUrgeToPushValue = (value: string) => {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase();
  if (!normalized) {
    return '';
  }

  if (normalized === 'yes' || normalized === '1065aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') {
    return 'yes';
  }

  if (normalized === 'no' || normalized === '1066aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') {
    return 'no';
  }

  return '';
};

export const normalizeLcgConceptKey = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toLowerCase();

export const isTerminateOngoingProgressAction = (action: string) => {
  const normalized = normalizeLcgConceptKey(action);
  return (
    normalized === '737fa73a-509f-40d8-9e84-91dc71db7f4c' ||
    normalized.includes('terminate ongoing progress') ||
    normalized.includes('terminate ongoing')
  );
};

export const resolveStopActionLabel = (action: string) => {
  const normalized = normalizeLcgConceptKey(action);

  if (normalized.includes('twin 1 birth') || normalized === 'd9ad3cc2-5800-4cd0-ab51-fa3306295617') {
    return null;
  }

  if (isTerminateOngoingProgressAction(action)) {
    return 'TERMINATED';
  }

  if (normalized === 'fb50f3e1-0971-4f82-9774-41ff57e38043' || normalized === 'delivery' || normalized === 'birth') {
    return 'BIRTH';
  }

  if (normalized === '160433aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' || normalized.includes('dead')) {
    return 'DEAD';
  }

  return null;
};

export const resolveSharedDecisionActionDisplayLabel = (action: string) => {
  const normalized = normalizeLcgConceptKey(action);

  if (isTerminateOngoingProgressAction(action)) {
    return 'Session Terminated';
  }

  if (
    normalized === '159739aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' ||
    normalized.includes('caesarean') ||
    normalized === 'cs'
  ) {
    return 'Emergency Caesarean section Prescribed';
  }

  if (normalized === '0dcc1312-e83e-4317-97c3-4b127b599744' || normalized.includes('referral')) {
    return 'Referral';
  }

  if (normalized === 'd9ad3cc2-5800-4cd0-ab51-fa3306295617' || normalized.includes('twin 1 birth')) {
    return 'Twin 1 Birth';
  }

  if (normalized === 'fb50f3e1-0971-4f82-9774-41ff57e38043' || normalized.includes('delivery')) {
    return 'BIRTH';
  }

  if (normalized === '160433aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' || normalized.includes('dead')) {
    return 'DEAD';
  }

  return action;
};

export const isSharedDecisionCriticalActionDisplayLabel = (label: string) =>
  label === 'Emergency Caesarean section Prescribed' || label === 'Referral';

export const resolveBirthActionLabel = (action: string) => {
  const normalized = String(action ?? '')
    .trim()
    .toLowerCase();

  if (
    normalized === 'd9ad3cc2-5800-4cd0-ab51-fa3306295617' ||
    normalized.includes('twin 1 birth') ||
    normalized === 'fb50f3e1-0971-4f82-9774-41ff57e38043' ||
    normalized === 'delivery'
  ) {
    return 'BIRTH';
  }

  return null;
};

export const SHARED_DECISION_GRID_TEXT_MAX_LENGTH = 80;

export const truncateSharedDecisionGridText = (
  text: string,
  maxLength: number = SHARED_DECISION_GRID_TEXT_MAX_LENGTH,
): { display: string; isTruncated: boolean } => {
  const normalized = String(text ?? '').trim();
  if (!normalized) {
    return { display: '', isTruncated: false };
  }

  if (normalized.length <= maxLength) {
    return { display: normalized, isTruncated: false };
  }

  return {
    display: `${normalized.slice(0, maxLength).trimEnd()}…`,
    isTruncated: true,
  };
};
