import { configSchema, type PictConfig } from '../config-schema';
import {
  buildEligibleObservationsUrl,
  buildPatientTriageReferralsUrl,
  buildPatientPictEncountersUrl,
  buildPatientPictHistory,
  buildPictEncountersUrl,
  buildPictWorklist,
  type FhirBundle,
  type RetestAppointment,
  buildWantsTestObservationsUrl,
  startOfTodayIso,
} from './pict.resource';

const pict = Object.fromEntries(
  Object.entries(configSchema.pict).map(([key, value]) => [key, (value as { _default: unknown })._default]),
) as unknown as PictConfig;

const MRN_TYPE = 'mrn-type-uuid';

const patient = (id: string, name: string, mrn: string) => ({
  resourceType: 'Patient' as const,
  id,
  name: [{ text: name }],
  identifier: [
    { value: `other-${mrn}`, use: 'usual', type: { coding: [{ code: 'other-type' }] } },
    { value: mrn, use: 'official', type: { coding: [{ code: MRN_TYPE }] } },
  ],
  gender: 'female',
  birthDate: '1990-05-01',
});

const eligibleObs = (id: string, patientUuid: string, at: string) => ({
  resourceType: 'Observation' as const,
  id,
  code: { coding: [{ code: pict.eligibilityConceptUuid }] },
  subject: { reference: `Patient/${patientUuid}` },
  effectiveDateTime: at,
  valueCodeableConcept: { coding: [{ code: pict.eligibleAnswerConceptUuid }] },
});

const wantsTestObs = (id: string, patientUuid: string, at: string) => ({
  ...eligibleObs(id, patientUuid, at),
  code: { coding: [{ code: pict.wantsTestConceptUuid }] },
  valueCodeableConcept: { coding: [{ code: pict.wantsTestYesAnswerConceptUuid }] },
});

const pictEncounter = (id: string, patientUuid: string, start: string) => ({
  resourceType: 'Encounter' as const,
  id,
  subject: { reference: `Patient/${patientUuid}` },
  period: { start },
});

const codedObs = (encounterId: string, concept: string, answer: string) => ({
  resourceType: 'Observation' as const,
  id: `${encounterId}-${concept}`,
  encounter: { reference: `Encounter/${encounterId}` },
  code: { coding: [{ code: concept }, { system: 'https://cielterminology.org', code: '999' }] },
  valueCodeableConcept: { coding: [{ code: answer }] },
});

const dateObs = (encounterId: string, concept: string, value: string) => ({
  resourceType: 'Observation' as const,
  id: `${encounterId}-${concept}`,
  encounter: { reference: `Encounter/${encounterId}` },
  code: { coding: [{ code: concept }] },
  valueDateTime: value,
});

const bundle = (...resources: Array<unknown>): FhirBundle => ({
  entry: resources.map((resource) => ({ resource })) as FhirBundle['entry'],
});

describe('PICT worklist URLs', () => {
  it('searches today’s eligible observations with the patient included', () => {
    const url = decodeURIComponent(buildEligibleObservationsUrl(pict, '2026-12-10T00:00:00+03:00'));
    expect(url).toContain(`/Observation?code=${pict.eligibilityConceptUuid}`);
    expect(url).toContain(`value-concept=${pict.eligibleAnswerConceptUuid}`);
    expect(url).toContain('date=ge2026-12-10T00:00:00+03:00');
    expect(url).toContain('_include=Observation:patient');
  });

  it('encodes the time zone offset so "+" is not read as a space', () => {
    expect(buildEligibleObservationsUrl(pict, '2026-12-10T00:00:00+03:00')).toContain(
      'ge2026-12-10T00%3A00%3A00%2B03%3A00',
    );
  });

  it('searches today’s "wants to test" answers with the patient included', () => {
    const url = decodeURIComponent(buildWantsTestObservationsUrl(pict, '2026-12-10T00:00:00+03:00'));
    expect(url).toContain(`/Observation?code=${pict.wantsTestConceptUuid}`);
    expect(url).toContain(`value-concept=${pict.wantsTestYesAnswerConceptUuid}`);
    expect(url).toContain('_include=Observation:patient');
  });

  it('searches today’s PICT encounters with their patients and observations', () => {
    const url = decodeURIComponent(buildPictEncountersUrl(pict, '2026-12-10T00:00:00+03:00'));
    expect(url).toContain(`/Encounter?type=${pict.encounterTypeUuid}`);
    expect(url).toContain('_include=Encounter:patient');
    expect(url).toContain('_revinclude=Observation:encounter');
  });

  it('searches all triage referrals of one patient', () => {
    const url = decodeURIComponent(buildPatientTriageReferralsUrl(pict, 'p1'));
    expect(url).toContain('patient=p1');
    expect(url).toContain(`code=${pict.eligibilityConceptUuid},${pict.wantsTestConceptUuid}`);
    expect(url).not.toContain('date=');
  });

  it('starts today at local midnight', () => {
    expect(startOfTodayIso(new Date('2026-12-10T15:20:00Z'))).toBe('2026-12-10T00:00:00+00:00');
  });
});

describe('buildPictWorklist', () => {
  it('lists eligible patients as waiting when they have no PICT encounter', () => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'), patient('p1', 'Abebe Kebede', 'MRN-1')),
      mrnIdentifierTypeUuid: MRN_TYPE,
    });

    expect(rows).toEqual([
      expect.objectContaining({
        patientUuid: 'p1',
        name: 'Abebe Kebede',
        identifier: 'MRN-1',
        gender: 'female',
        birthDate: '1990-05-01',
        source: 'eligible',
        triagedAt: '2026-12-10T08:00:00Z',
        status: 'pending',
      }),
    ]);
    expect(rows[0].pictEncounterUuid).toBeUndefined();
  });

  it('keeps one row per patient, with the latest eligibility time', () => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(
        eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'),
        eligibleObs('o2', 'p1', '2026-12-10T10:00:00Z'),
        patient('p1', 'Abebe Kebede', 'MRN-1'),
      ),
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].triagedAt).toBe('2026-12-10T10:00:00Z');
  });

  it.each([
    ['negative', pict.negativeConceptUuid],
    ['positive', pict.positiveConceptUuid],
    ['inconclusive', pict.inconclusiveConceptUuid],
  ])('reads a %s final result from the PICT encounter', (status, answer) => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'), patient('p1', 'A', 'M1')),
      pictEncountersBundle: bundle(
        pictEncounter('e1', 'p1', '2026-12-10T09:00:00Z'),
        codedObs('e1', pict.consentConceptUuid, '1065AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'),
        codedObs('e1', pict.finalResultConceptUuid, answer),
      ),
    });

    expect(rows[0]).toEqual(expect.objectContaining({ status, pictEncounterUuid: 'e1' }));
  });

  it('marks a patient who did not consent as declined', () => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'), patient('p1', 'A', 'M1')),
      pictEncountersBundle: bundle(
        pictEncounter('e1', 'p1', '2026-12-10T09:00:00Z'),
        codedObs('e1', pict.consentConceptUuid, pict.consentDeclinedAnswerConceptUuid),
      ),
    });

    expect(rows[0].status).toBe('declined');
  });

  it('marks a PICT encounter without a result or refusal as in progress', () => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'), patient('p1', 'A', 'M1')),
      pictEncountersBundle: bundle(pictEncounter('e1', 'p1', '2026-12-10T09:00:00Z')),
    });

    expect(rows[0].status).toBe('inProgress');
  });

  it('returns the result and, for an inconclusive result, the retest date', () => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(
        eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'),
        eligibleObs('o2', 'p2', '2026-12-10T08:30:00Z'),
        patient('p1', 'A', 'M1'),
        patient('p2', 'B', 'M2'),
      ),
      pictEncountersBundle: bundle(
        pictEncounter('e1', 'p1', '2026-12-10T09:00:00Z'),
        codedObs('e1', pict.finalResultConceptUuid, pict.positiveConceptUuid),
        pictEncounter('e2', 'p2', '2026-12-10T09:30:00Z'),
        codedObs('e2', pict.finalResultConceptUuid, pict.inconclusiveConceptUuid),
        dateObs('e2', pict.retestDateConceptUuid, '2026-12-24T00:00:00+03:00'),
      ),
    });

    const byPatient = Object.fromEntries(rows.map((row) => [row.patientUuid, row]));
    expect(byPatient.p1).toEqual(expect.objectContaining({ status: 'positive' }));
    expect(byPatient.p1.retestDate).toBeUndefined();
    expect(byPatient.p2).toEqual(
      expect.objectContaining({ status: 'inconclusive', retestDate: '2026-12-24T00:00:00+03:00' }),
    );
  });

  it('uses the latest PICT encounter of the day', () => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'), patient('p1', 'A', 'M1')),
      pictEncountersBundle: bundle(
        pictEncounter('late', 'p1', '2026-12-10T11:00:00Z'),
        codedObs('late', pict.finalResultConceptUuid, pict.negativeConceptUuid),
        pictEncounter('early', 'p1', '2026-12-10T09:00:00Z'),
        codedObs('early', pict.consentConceptUuid, pict.consentDeclinedAnswerConceptUuid),
      ),
    });

    expect(rows[0]).toEqual(expect.objectContaining({ status: 'negative', pictEncounterUuid: 'late' }));
  });

  it('lists patients who are not eligible but want a test', () => {
    const rows = buildPictWorklist({
      pict,
      wantsTestBundle: bundle(wantsTestObs('o1', 'p1', '2026-12-10T08:00:00Z'), patient('p1', 'Abebe', 'MRN-1')),
      mrnIdentifierTypeUuid: MRN_TYPE,
    });

    expect(rows).toEqual([
      expect.objectContaining({
        patientUuid: 'p1',
        name: 'Abebe',
        identifier: 'MRN-1',
        source: 'requested',
        triagedAt: '2026-12-10T08:00:00Z',
        status: 'pending',
      }),
    ]);
  });

  it('shows a patient with both triage answers once, as eligible', () => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'), patient('p1', 'A', 'M1')),
      wantsTestBundle: bundle(wantsTestObs('o2', 'p1', '2026-12-10T10:00:00Z'), patient('p1', 'A', 'M1')),
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual(expect.objectContaining({ source: 'eligible', triagedAt: '2026-12-10T08:00:00Z' }));
  });

  it('adds patients tested today without being sent (walk-ins), so their form can be edited', () => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'), patient('p1', 'A', 'M1')),
      pictEncountersBundle: bundle(
        pictEncounter('e9', 'p9', '2026-12-10T09:00:00Z'),
        codedObs('e9', pict.finalResultConceptUuid, pict.negativeConceptUuid),
        patient('p9', 'Walk In', 'MRN-9'),
      ),
      mrnIdentifierTypeUuid: MRN_TYPE,
    });

    const byPatient = Object.fromEntries(rows.map((row) => [row.patientUuid, row]));
    expect(Object.keys(byPatient).sort()).toEqual(['p1', 'p9']);
    expect(byPatient.p9).toEqual(
      expect.objectContaining({
        name: 'Walk In',
        identifier: 'MRN-9',
        source: 'walkIn',
        status: 'negative',
        pictEncounterUuid: 'e9',
      }),
    );
    expect(byPatient.p9.triagedAt).toBeUndefined();
  });

  it('adds patients who have a PICT retest appointment today and ignores other appointments', () => {
    const appointments: Array<RetestAppointment> = [
      {
        uuid: 'a1',
        status: 'Scheduled',
        service: { uuid: pict.retestAppointmentServiceUuid },
        patient: { uuid: 'p5', name: 'Retest Patient', identifier: 'MRN-5', gender: 'M', birthDate: 631152000000 },
      },
      {
        uuid: 'a2',
        status: 'Cancelled',
        service: { uuid: pict.retestAppointmentServiceUuid },
        patient: { uuid: 'p6', name: 'Cancelled' },
      },
      { uuid: 'a3', status: 'Scheduled', service: { uuid: 'other-service' }, patient: { uuid: 'p7', name: 'Other' } },
      {
        uuid: 'a4',
        status: 'Scheduled',
        service: { uuid: pict.retestAppointmentServiceUuid },
        patient: { uuid: 'p1', name: 'A' },
      },
    ];

    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(eligibleObs('o1', 'p1', '2026-12-10T08:00:00Z'), patient('p1', 'A', 'M1')),
      retestAppointments: appointments,
    });

    const byPatient = Object.fromEntries(rows.map((row) => [row.patientUuid, row]));
    expect(Object.keys(byPatient).sort()).toEqual(['p1', 'p5']);
    expect(byPatient.p1).toEqual(expect.objectContaining({ source: 'eligible', triagedAt: '2026-12-10T08:00:00Z' }));
    expect(byPatient.p5).toEqual(
      expect.objectContaining({
        name: 'Retest Patient',
        identifier: 'MRN-5',
        birthDate: '1990-01-01',
        source: 'retest',
        status: 'pending',
      }),
    );
    expect(byPatient.p5.triagedAt).toBeUndefined();
  });

  it('lists waiting patients first, then the most recently triaged', () => {
    const rows = buildPictWorklist({
      pict,
      eligibleBundle: bundle(
        eligibleObs('o1', 'tested', '2026-12-10T11:00:00Z'),
        eligibleObs('o2', 'early', '2026-12-10T08:00:00Z'),
        eligibleObs('o3', 'late', '2026-12-10T10:00:00Z'),
        patient('tested', 'T', 'M1'),
        patient('early', 'E', 'M2'),
        patient('late', 'L', 'M3'),
      ),
      pictEncountersBundle: bundle(
        pictEncounter('e1', 'tested', '2026-12-10T11:30:00Z'),
        codedObs('e1', pict.finalResultConceptUuid, pict.negativeConceptUuid),
      ),
    });

    expect(rows.map((row) => row.patientUuid)).toEqual(['late', 'early', 'tested']);
  });

  it('returns an empty list when nothing has loaded', () => {
    expect(buildPictWorklist({ pict })).toEqual([]);
  });
});

describe('buildPatientPictHistory', () => {
  it('searches all PICT encounters of the patient with their observations', () => {
    const url = decodeURIComponent(buildPatientPictEncountersUrl(pict, 'p1'));
    expect(url).toContain('patient=p1');
    expect(url).toContain(`type=${pict.encounterTypeUuid}`);
    expect(url).toContain('_revinclude=Observation:encounter');
    expect(url).not.toContain('date=');
  });

  it('returns one entry per encounter, newest first, with result, retest date and provider', () => {
    const history = buildPatientPictHistory(
      pict,
      bundle(
        {
          ...pictEncounter('old', 'p1', '2026-03-02T10:00:00Z'),
          participant: [{ individual: { display: 'Dr. Sara' } }],
        },
        codedObs('old', pict.finalResultConceptUuid, pict.negativeConceptUuid),
        {
          ...pictEncounter('new', 'p1', '2026-12-10T10:00:00Z'),
          participant: [{ individual: { display: 'Dr. Abebe' } }],
        },
        codedObs('new', pict.finalResultConceptUuid, pict.inconclusiveConceptUuid),
        dateObs('new', pict.retestDateConceptUuid, '2026-12-24T00:00:00+03:00'),
        pictEncounter('declined', 'p1', '2026-06-01T10:00:00Z'),
        codedObs('declined', pict.consentConceptUuid, pict.consentDeclinedAnswerConceptUuid),
      ),
    );

    expect(history).toEqual([
      {
        encounterUuid: 'new',
        date: '2026-12-10T10:00:00Z',
        status: 'inconclusive',
        retestDate: '2026-12-24T00:00:00+03:00',
        provider: 'Dr. Abebe',
      },
      {
        encounterUuid: 'declined',
        date: '2026-06-01T10:00:00Z',
        status: 'declined',
        retestDate: undefined,
        provider: undefined,
      },
      {
        encounterUuid: 'old',
        date: '2026-03-02T10:00:00Z',
        status: 'negative',
        retestDate: undefined,
        provider: 'Dr. Sara',
      },
    ]);
  });

  it('returns nothing before the data has loaded', () => {
    expect(buildPatientPictHistory(pict, undefined)).toEqual([]);
  });
});
