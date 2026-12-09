import type { BedLayout, InpatientAdmission } from '../admitted-patients/ward.types';

export function resolvePatientWardUuid(
  admission: InpatientAdmission | null | undefined,
  sourceBedId: number | undefined,
  beds: BedLayout[],
): string | undefined {
  return admission?.currentInpatientLocation?.uuid ?? beds.find((bed) => bed.bedId === sourceBedId)?.wardUuid;
}

/**
 * Beds for a swap inside the patient's ward.
 * Layouts that have no ward uuid are already a single ward and stay as they are.
 * When wards are combined, a missing patient ward returns no beds so another ward cannot be chosen.
 */
export function bedsInPatientWard(beds: BedLayout[], patientWardUuid?: string): BedLayout[] {
  const bedsHaveWard = beds.some((bed) => bed.wardUuid);
  if (!bedsHaveWard) {
    return beds;
  }
  if (!patientWardUuid) {
    return [];
  }
  return beds.filter((bed) => bed.wardUuid === patientWardUuid);
}
