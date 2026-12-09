import type { InpatientAdmission, BedLayout } from '../admitted-patients/ward.types';

export interface AllWardsAdmissionLocation {
  ward?: { uuid?: string; display?: string };
  bedLayouts?: Array<Partial<BedLayout> & { bedId?: number; bedNumber?: string; location?: string }>;
}

/**
 * Beds from every admission location, labeled with that ward's name.
 * Layout positions that have no bed are left out.
 */
export function bedsForAllWards(locations: AllWardsAdmissionLocation[]): BedLayout[] {
  return locations.flatMap((location) => {
    const wardName = location.ward?.display ?? '';
    return (location.bedLayouts ?? [])
      .filter((layout) => layout.bedId)
      .map(
        (layout) =>
          ({
            ...layout,
            wardUuid: location.ward?.uuid,
            location: layout.location || wardName,
            patients: layout.patients ?? [],
            bedTagMaps: layout.bedTagMaps ?? [],
          } as BedLayout),
      );
  });
}

export function admissionsByPatientUuid(admissions: InpatientAdmission[]): Map<string, InpatientAdmission> {
  const byPatient = new Map<string, InpatientAdmission>();
  for (const admission of admissions) {
    if (admission?.patient?.uuid) {
      byPatient.set(admission.patient.uuid, admission);
    }
  }
  return byPatient;
}
