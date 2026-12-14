import type { BedLayout, InpatientAdmission } from '../admitted-patients/ward.types';
import { bedsInPatientWard, resolvePatientWardUuid } from './patient-ward-beds';

function bed(bedId: number, bedNumber: string, wardUuid: string): BedLayout {
  return { bedId, bedNumber, wardUuid } as BedLayout;
}

describe('bedsInPatientWard', () => {
  it('keeps only the patient ward when two wards share a bed number', () => {
    const beds = [bed(11, '1', 'medical-ward'), bed(22, '1', 'surgical-ward')];

    expect(bedsInPatientWard(beds, 'medical-ward').map((item) => item.bedId)).toEqual([11]);
  });

  it('returns every bed when the list is already a single ward', () => {
    const beds = [{ bedId: 11, bedNumber: '1' } as BedLayout];

    expect(bedsInPatientWard(beds, undefined)).toEqual(beds);
  });

  it('returns no beds when combined wards have no patient ward', () => {
    const beds = [bed(11, '1', 'medical-ward')];

    expect(bedsInPatientWard(beds, undefined)).toEqual([]);
  });
});

describe('resolvePatientWardUuid', () => {
  it('uses the admission ward, then the source bed ward', () => {
    const beds = [bed(11, '1', 'medical-ward')];

    const admission = { currentInpatientLocation: { uuid: 'admission-ward' } } as InpatientAdmission;
    expect(resolvePatientWardUuid(admission, 11, beds)).toBe('admission-ward');
    expect(resolvePatientWardUuid(null, 11, beds)).toBe('medical-ward');
  });
});
