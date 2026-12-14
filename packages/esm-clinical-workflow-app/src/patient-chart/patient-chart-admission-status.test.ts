import { isPatientCurrentlyAdmitted, isPatientDischarged } from './patient-chart-admission-status';

const types = {
  admissionEncounterTypeUuid: 'admission',
  transferWithinHospitalEncounterTypeUuid: 'transfer',
  exitFromInpatientEncounterTypeUuid: 'exit',
  ipdDischargeEncounterTypeUuid: 'ipd-discharge',
};

function encounter(type: string, encounterDatetime: string) {
  return { encounterType: { uuid: type }, encounterDatetime };
}

describe('patient chart admission status', () => {
  it('treats a visit with no admission or discharge encounters as neither', () => {
    const encounters = [encounter('visit-note', '2026-01-01T08:00:00.000Z')];

    expect(isPatientCurrentlyAdmitted(encounters, types)).toBe(false);
    expect(isPatientDischarged(encounters, types)).toBe(false);
  });

  it('treats an admission encounter as currently admitted', () => {
    const encounters = [encounter('admission', '2026-01-01T08:00:00.000Z')];

    expect(isPatientCurrentlyAdmitted(encounters, types)).toBe(true);
    expect(isPatientDischarged(encounters, types)).toBe(false);
  });

  it('treats an in-hospital transfer as an open admission', () => {
    const encounters = [encounter('transfer', '2026-01-02T08:00:00.000Z')];

    expect(isPatientCurrentlyAdmitted(encounters, types)).toBe(true);
    expect(isPatientDischarged(encounters, types)).toBe(false);
  });

  it('keeps the patient admitted after the clinical discharge form until they exit inpatient care', () => {
    const encounters = [
      encounter('admission', '2026-01-01T08:00:00.000Z'),
      encounter('ipd-discharge', '2026-01-03T08:00:00.000Z'),
    ];

    expect(isPatientCurrentlyAdmitted(encounters, types)).toBe(true);
    expect(isPatientDischarged(encounters, types)).toBe(true);
  });

  it('ends the admission when a later exit encounter exists', () => {
    const encounters = [
      encounter('admission', '2026-01-01T08:00:00.000Z'),
      encounter('ipd-discharge', '2026-01-03T08:00:00.000Z'),
      encounter('exit', '2026-01-03T10:00:00.000Z'),
    ];

    expect(isPatientCurrentlyAdmitted(encounters, types)).toBe(false);
    expect(isPatientDischarged(encounters, types)).toBe(true);
  });

  it('reopens admission when a later admission follows discharge', () => {
    const encounters = [
      encounter('admission', '2026-01-01T08:00:00.000Z'),
      encounter('exit', '2026-01-03T10:00:00.000Z'),
      encounter('admission', '2026-01-04T08:00:00.000Z'),
    ];

    expect(isPatientCurrentlyAdmitted(encounters, types)).toBe(true);
    expect(isPatientDischarged(encounters, types)).toBe(false);
  });

  it('treats an exit without an admission encounter as discharged', () => {
    const encounters = [encounter('exit', '2026-01-03T10:00:00.000Z')];

    expect(isPatientCurrentlyAdmitted(encounters, types)).toBe(false);
    expect(isPatientDischarged(encounters, types)).toBe(true);
  });

  it('ignores encounters when the matching type uuid is not configured', () => {
    const encounters = [encounter('admission', '2026-01-01T08:00:00.000Z')];

    expect(isPatientCurrentlyAdmitted(encounters, {})).toBe(false);
    expect(isPatientDischarged(encounters, {})).toBe(false);
  });
});
