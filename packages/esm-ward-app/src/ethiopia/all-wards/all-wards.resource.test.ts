import { admissionsByPatientUuid, bedsForAllWards } from './all-wards.resource';
import type { InpatientAdmission } from '../admitted-patients/ward.types';

describe('bedsForAllWards', () => {
  it('keeps real beds from every ward and labels them with the ward name', () => {
    const beds = bedsForAllWards([
      {
        ward: { uuid: 'medical-ward', display: 'Medical ward' },
        bedLayouts: [
          { bedId: 1, bedNumber: 'MW-1', location: '', patients: [] },
          { bedId: 0, bedNumber: 'empty-slot' },
        ],
      },
      {
        ward: { uuid: 'surgical-ward', display: 'Surgical ward' },
        bedLayouts: [{ bedId: 2, bedNumber: 'SW-1', location: 'Surgical ward', patients: [] }],
      },
    ]);

    expect(beds.map((bed) => [bed.bedNumber, bed.location, bed.wardUuid])).toEqual([
      ['MW-1', 'Medical ward', 'medical-ward'],
      ['SW-1', 'Surgical ward', 'surgical-ward'],
    ]);
  });
});

describe('admissionsByPatientUuid', () => {
  it('indexes admissions by patient', () => {
    const admission = { patient: { uuid: 'patient-1' } } as InpatientAdmission;
    const byPatient = admissionsByPatientUuid([admission, undefined as unknown as InpatientAdmission]);

    expect(byPatient.get('patient-1')).toBe(admission);
    expect(byPatient.size).toBe(1);
  });
});
