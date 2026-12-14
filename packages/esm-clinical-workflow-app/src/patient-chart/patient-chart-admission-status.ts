import type { Encounter } from '@openmrs/esm-framework';

export interface AdmissionEncounterTypes {
  admissionEncounterTypeUuid?: string;
  transferWithinHospitalEncounterTypeUuid?: string;
  exitFromInpatientEncounterTypeUuid?: string;
  ipdDischargeEncounterTypeUuid?: string;
}

type EncounterLike = Pick<Encounter, 'encounterDatetime' | 'encounterType'>;

/**
 * Latest timestamp among encounters of the given types.
 * Encounters without a parseable datetime sort before dated ones, and later array order breaks ties.
 */
function latestEncounterTime(
  encounters: ReadonlyArray<EncounterLike> | undefined,
  typeUuids: Array<string | undefined>,
): number | null {
  const ids = new Set(typeUuids.filter((uuid): uuid is string => Boolean(uuid)));
  if (!ids.size || !encounters?.length) {
    return null;
  }

  let latest: number | null = null;
  encounters.forEach((encounter, index) => {
    const typeUuid = encounter.encounterType?.uuid;
    if (!typeUuid || !ids.has(typeUuid)) {
      return;
    }
    const parsed = Date.parse(encounter.encounterDatetime ?? '');
    const time = Number.isNaN(parsed) ? index : parsed;
    if (latest === null || time >= latest) {
      latest = time;
    }
  });
  return latest;
}

function latestAdmissionTime(
  encounters: ReadonlyArray<EncounterLike> | undefined,
  types: AdmissionEncounterTypes,
): number | null {
  return latestEncounterTime(encounters, [
    types.admissionEncounterTypeUuid,
    types.transferWithinHospitalEncounterTypeUuid,
  ]);
}

/**
 * True when the latest admission or in-hospital transfer is still open.
 * A later exit-from-inpatient encounter ends the admission. A clinical discharge form does not.
 */
export function isPatientCurrentlyAdmitted(
  encounters: ReadonlyArray<EncounterLike> | undefined,
  types: AdmissionEncounterTypes,
): boolean {
  const admittedAt = latestAdmissionTime(encounters, types);
  if (admittedAt === null) {
    return false;
  }
  const exitedAt = latestEncounterTime(encounters, [types.exitFromInpatientEncounterTypeUuid]);
  return exitedAt === null || admittedAt > exitedAt;
}

/**
 * True when the latest discharge event is an IPD discharge or an exit from inpatient,
 * and no later admission or transfer has reopened the stay.
 */
export function isPatientDischarged(
  encounters: ReadonlyArray<EncounterLike> | undefined,
  types: AdmissionEncounterTypes,
): boolean {
  const dischargedAt = latestEncounterTime(encounters, [
    types.ipdDischargeEncounterTypeUuid,
    types.exitFromInpatientEncounterTypeUuid,
  ]);
  if (dischargedAt === null) {
    return false;
  }
  const admittedAt = latestAdmissionTime(encounters, types);
  return admittedAt === null || dischargedAt >= admittedAt;
}
