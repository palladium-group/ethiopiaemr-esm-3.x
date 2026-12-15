import { type Encounter, launchWorkspace2, openmrsFetch, showModal, showSnackbar } from '@openmrs/esm-framework';
import { configSchema, type PictConfig } from '../config-schema';
import { createVisitForPatient, getCurrentVisitForPatient, invalidateVisitCache } from '../triage/triage.resource';
import {
  buildRetestAppointmentTimes,
  decideSameDayTest,
  getInconclusiveRetestDate,
  handlePictEncounterSaved,
  launchPictForm,
} from './pict-form';
import { mutatePictWorklist } from './pict.resource';

jest.mock('@openmrs/esm-framework', () => ({
  ...jest.requireActual('@openmrs/esm-framework'),
  fetchCurrentPatient: jest.fn().mockResolvedValue({ id: 'patient-1', name: [{ given: ['Selam'], family: 'Demo' }] }),
  formatDate: jest.fn((date: Date) => date.toISOString().slice(0, 10)),
  launchWorkspace2: jest.fn(),
  showModal: jest.fn(),
  openmrsFetch: jest.fn(),
  showSnackbar: jest.fn(),
  translateFrom: jest.fn((_module: string, _key: string, fallback: string) => fallback),
}));

jest.mock('../triage/triage.resource', () => ({
  createVisitForPatient: jest.fn(),
  getCurrentVisitForPatient: jest.fn(),
  invalidateVisitCache: jest.fn(),
}));

jest.mock('./pict.resource', () => ({
  ...jest.requireActual('./pict.resource'),
  mutatePictWorklist: jest.fn(),
}));

const mockOpenmrsFetch = openmrsFetch as jest.Mock;
const mockShowSnackbar = showSnackbar as jest.Mock;
const mockLaunchWorkspace2 = launchWorkspace2 as jest.Mock;
const mockGetCurrentVisit = getCurrentVisitForPatient as jest.Mock;
const mockCreateVisit = createVisitForPatient as jest.Mock;
const mockShowModal = showModal as jest.Mock;

const pict = Object.fromEntries(
  Object.entries(configSchema.pict).map(([key, value]) => [key, (value as { _default: unknown })._default]),
) as unknown as PictConfig;

const obs = (concept: string, value: unknown, voided = false) => ({ concept: { uuid: concept }, value, voided });
const encounterWith = (...observations: Array<ReturnType<typeof obs>>) =>
  ({ uuid: 'enc-1', location: { uuid: 'loc-enc' }, obs: observations } as unknown as Encounter);

const inconclusiveEncounter = encounterWith(
  obs(pict.finalResultConceptUuid, { uuid: pict.inconclusiveConceptUuid }),
  obs(pict.retestDateConceptUuid, '2026-12-24T00:00:00.000+0000'),
);

describe('getInconclusiveRetestDate', () => {
  it('returns the retest date only for an inconclusive result', () => {
    expect(getInconclusiveRetestDate(inconclusiveEncounter, pict)).toBe('2026-12-24T00:00:00.000+0000');
    expect(
      getInconclusiveRetestDate(
        encounterWith(
          obs(pict.finalResultConceptUuid, { uuid: pict.negativeConceptUuid }),
          obs(pict.retestDateConceptUuid, '2026-12-24T00:00:00.000+0000'),
        ),
        pict,
      ),
    ).toBeUndefined();
  });

  it('returns undefined when the date is missing', () => {
    expect(
      getInconclusiveRetestDate(
        encounterWith(obs(pict.finalResultConceptUuid, { uuid: pict.inconclusiveConceptUuid })),
        pict,
      ),
    ).toBeUndefined();
  });
});

describe('buildRetestAppointmentTimes', () => {
  it('books the configured start time and duration on the retest date', () => {
    expect(buildRetestAppointmentTimes('2026-12-24T00:00:00.000+0000', pict)).toEqual({
      startDateTime: '2026-12-24T08:30:00.000+0000',
      endDateTime: '2026-12-24T09:00:00.000+0000',
    });
  });
});

const referral = (concept: string, answer: string, at: string) => ({
  resourceType: 'Observation' as const,
  id: `${concept}-${at}`,
  code: { coding: [{ code: concept }] },
  effectiveDateTime: at,
  valueCodeableConcept: { coding: [{ code: answer }] },
});
const eligibleOn = (at: string) => referral(pict.eligibilityConceptUuid, pict.eligibleAnswerConceptUuid, at);
const wantsTestOn = (at: string) => referral(pict.wantsTestConceptUuid, pict.wantsTestYesAnswerConceptUuid, at);

describe('decideSameDayTest', () => {
  const testedAt = '2026-12-10T09:00:00Z';

  it('is Yes when triage sent the patient on the test day', () => {
    expect(
      decideSameDayTest({ pict, testedAt, triageReferrals: [eligibleOn('2026-12-10T07:00:00Z')], previousTests: [] }),
    ).toBe(pict.sameDayYesAnswerConceptUuid);
  });

  it('counts a "wants to test" answer like eligibility', () => {
    expect(
      decideSameDayTest({ pict, testedAt, triageReferrals: [wantsTestOn('2026-12-10T07:00:00Z')], previousTests: [] }),
    ).toBe(pict.sameDayYesAnswerConceptUuid);
  });

  it('is No when triage sent the patient on an earlier day', () => {
    expect(
      decideSameDayTest({ pict, testedAt, triageReferrals: [eligibleOn('2026-12-08T07:00:00Z')], previousTests: [] }),
    ).toBe(pict.sameDayNoAnswerConceptUuid);
  });

  it('is not recorded when triage did not send the patient', () => {
    expect(decideSameDayTest({ pict, testedAt, triageReferrals: [], previousTests: [] })).toBeUndefined();
    expect(
      decideSameDayTest({
        pict,
        testedAt,
        triageReferrals: [
          referral(pict.eligibilityConceptUuid, '1066AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', '2026-12-10T07:00:00Z'),
        ],
        previousTests: [],
      }),
    ).toBeUndefined();
  });

  it('ignores a referral already answered by an earlier test (e.g. a retest)', () => {
    expect(
      decideSameDayTest({
        pict,
        testedAt,
        triageReferrals: [eligibleOn('2026-11-26T07:00:00Z')],
        previousTests: [{ date: '2026-11-26T09:00:00Z' }],
      }),
    ).toBeUndefined();
  });

  it('ignores referrals after the test', () => {
    expect(
      decideSameDayTest({ pict, testedAt, triageReferrals: [eligibleOn('2026-12-11T07:00:00Z')], previousTests: [] }),
    ).toBeUndefined();
  });
});

describe('handlePictEncounterSaved', () => {
  // "Today" is 10 Dec 2026, so the 24 Dec retest is in the future.
  beforeAll(() => jest.useFakeTimers({ now: new Date('2026-12-10T09:00:00Z'), advanceTimers: true }));
  afterAll(() => jest.useRealTimers());
  beforeEach(() => {
    jest.clearAllMocks();
    mockOpenmrsFetch.mockReset();
  });

  const retestAppointment = (uuid: string, status: string, start: string, serviceUuid?: string) => ({
    uuid,
    status,
    startDateTime: Date.parse(start),
    service: { uuid: serviceUuid ?? pict.retestAppointmentServiceUuid },
  });

  /** Answers each request by its URL; any handler may throw to simulate a failure. */
  const serve = ({
    appointments = [] as Array<unknown>,
    referrals = [] as Array<unknown>,
    statusChange = () => ({ data: {} }),
    booking = () => ({ data: { uuid: 'new-appt' } }),
    obsPost = () => ({ data: { uuid: 'obs-1' } }),
    storedObs,
  }: {
    appointments?: Array<unknown>;
    referrals?: Array<unknown>;
    statusChange?: () => unknown;
    booking?: () => unknown;
    obsPost?: () => unknown;
    /** The encounter's observations as the server returns them after the save; omitted = request fails. */
    storedObs?: Array<unknown>;
  } = {}) =>
    mockOpenmrsFetch.mockImplementation(async (url: string) => {
      if (url.includes('/appointments/search')) {
        return { data: appointments };
      }
      if (url.includes('/status-change')) {
        return statusChange();
      }
      if (url.endsWith('/appointment')) {
        return booking();
      }
      if (url.includes('/Observation?')) {
        return { data: { entry: referrals.map((resource) => ({ resource })) } };
      }
      if (url.includes('/Encounter?')) {
        return { data: { entry: [] } };
      }
      if (url.endsWith('/obs')) {
        return obsPost();
      }
      if (url.includes('/encounter/') && storedObs) {
        return { data: { obs: storedObs } };
      }
      throw new Error(`Unexpected request ${url}`);
    });

  const callsTo = (match: (url: string) => boolean) =>
    mockOpenmrsFetch.mock.calls.filter(([url]) => match(String(url)));
  const statusChangeCalls = () => callsTo((url) => url.includes('/status-change'));
  const bookingCalls = () => callsTo((url) => url.endsWith('/appointment'));
  const obsCalls = () => callsTo((url) => url.endsWith('/obs'));

  const negativeEncounter = encounterWith(obs(pict.finalResultConceptUuid, { uuid: pict.negativeConceptUuid }));

  it('books a PICT retest appointment for an inconclusive result', async () => {
    serve();

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(bookingCalls()).toHaveLength(1);
    const [, request] = bookingCalls()[0];
    expect(request.method).toBe('POST');
    expect(request.body).toEqual(
      expect.objectContaining({
        patientUuid: 'patient-1',
        serviceUuid: pict.retestAppointmentServiceUuid,
        startDateTime: '2026-12-24T08:30:00.000+0000',
        endDateTime: '2026-12-24T09:00:00.000+0000',
        appointmentKind: 'Scheduled',
        locationUuid: 'loc-enc',
      }),
    );
    expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'success' }));
    expect(mutatePictWorklist).toHaveBeenCalled();
  });

  it('does not book a second appointment when one is already booked on the retest date', async () => {
    serve({
      appointments: [
        retestAppointment('old', 'Cancelled', '2026-11-20T08:30:00Z'),
        retestAppointment('appt-1', 'Scheduled', '2026-12-24T08:30:00Z'),
      ],
    });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(bookingCalls()).toHaveLength(0);
    expect(statusChangeCalls()).toHaveLength(0);
    expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'info' }));
    expect(mutatePictWorklist).toHaveBeenCalled();
  });

  it('books the retest date even when another retest is booked on a different date', async () => {
    serve({ appointments: [retestAppointment('other-date', 'Scheduled', '2027-01-05T08:30:00Z')] });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(bookingCalls()).toHaveLength(1);
    expect(bookingCalls()[0][1].body.startDateTime).toBe('2026-12-24T08:30:00.000+0000');
    expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'success' }));
  });

  describe('when an existing PICT form is edited', () => {
    const appointmentCalls = () => callsTo((url) => url.includes('/appointments') || url.endsWith('/appointment'));

    it('leaves appointments untouched when the result and retest date did not change (e.g. a note)', async () => {
      serve({ appointments: [retestAppointment('due', 'Scheduled', '2026-12-10T05:30:00Z')] });

      await handlePictEncounterSaved({
        encounter: negativeEncounter,
        previousEncounter: negativeEncounter,
        patientUuid: 'patient-1',
        pict,
      });
      await handlePictEncounterSaved({
        encounter: inconclusiveEncounter,
        previousEncounter: inconclusiveEncounter,
        patientUuid: 'patient-1',
        pict,
      });

      expect(appointmentCalls()).toHaveLength(0);
      expect(mutatePictWorklist).toHaveBeenCalled();
    });

    it('completes due appointments when the edit adds the first result', async () => {
      serve({
        appointments: [retestAppointment('due', 'Scheduled', '2026-12-10T05:30:00Z')],
        storedObs: negativeEncounter.obs,
      });

      await handlePictEncounterSaved({
        encounter: negativeEncounter,
        previousEncounter: encounterWith(obs(pict.consentConceptUuid, { uuid: pict.consentDeclinedAnswerConceptUuid })),
        patientUuid: 'patient-1',
        pict,
      });

      expect(statusChangeCalls().map(([url]) => url)).toEqual([
        expect.stringContaining('/appointments/due/status-change'),
      ]);
    });

    it('books a retest, without completing anything, when the edit changes the result to inconclusive', async () => {
      serve({
        appointments: [retestAppointment('due', 'Scheduled', '2026-12-10T05:30:00Z')],
        storedObs: inconclusiveEncounter.obs,
      });

      await handlePictEncounterSaved({
        encounter: inconclusiveEncounter,
        previousEncounter: negativeEncounter,
        patientUuid: 'patient-1',
        pict,
      });

      expect(statusChangeCalls()).toHaveLength(0);
      expect(bookingCalls()).toHaveLength(1);
    });

    it('books the new date and warns about the old appointment when the retest date is changed', async () => {
      const edited = encounterWith(
        obs(pict.finalResultConceptUuid, { uuid: pict.inconclusiveConceptUuid }),
        obs(pict.retestDateConceptUuid, '2026-12-28T00:00:00.000+0000'),
      );
      serve({
        appointments: [retestAppointment('old-date', 'Scheduled', '2026-12-24T08:30:00Z')],
        storedObs: edited.obs,
      });

      await handlePictEncounterSaved({
        encounter: edited,
        previousEncounter: inconclusiveEncounter,
        patientUuid: 'patient-1',
        pict,
      });

      expect(statusChangeCalls()).toHaveLength(0);
      expect(bookingCalls()).toHaveLength(1);
      expect(bookingCalls()[0][1].body.startDateTime).toBe('2026-12-28T08:30:00.000+0000');
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'warning', title: 'Check the old retest appointment' }),
      );
    });

    it('reads the whole saved encounter, since the form engine passes only the changed observations', async () => {
      const newRetestDate = obs(pict.retestDateConceptUuid, '2026-12-28T00:00:00.000+0000');
      serve({
        appointments: [retestAppointment('old-date', 'Scheduled', '2026-12-24T08:30:00Z')],
        storedObs: [obs(pict.finalResultConceptUuid, { uuid: pict.inconclusiveConceptUuid }), newRetestDate],
      });

      await handlePictEncounterSaved({
        encounter: encounterWith(newRetestDate),
        previousEncounter: inconclusiveEncounter,
        patientUuid: 'patient-1',
        pict,
      });

      expect(callsTo((url) => url.includes('/encounter/enc-1?v=custom:'))).toHaveLength(1);
      expect(bookingCalls()).toHaveLength(1);
      expect(bookingCalls()[0][1].body.startDateTime).toBe('2026-12-28T08:30:00.000+0000');
    });

    it('tells staff to check the retest appointment when the edited encounter cannot be read back', async () => {
      serve({ appointments: [retestAppointment('old-date', 'Scheduled', '2026-12-24T08:30:00Z')] });

      await handlePictEncounterSaved({
        encounter: encounterWith(obs(pict.retestDateConceptUuid, '2026-12-28T00:00:00.000+0000')),
        previousEncounter: inconclusiveEncounter,
        patientUuid: 'patient-1',
        pict,
      });

      expect(appointmentCalls()).toHaveLength(0);
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'warning', title: 'Check the retest appointment' }),
      );
      expect(mutatePictWorklist).toHaveBeenCalled();
    });

    it('warns about the booked retest when the edit changes an inconclusive result', async () => {
      serve({
        appointments: [retestAppointment('booked', 'Scheduled', '2026-12-24T08:30:00Z')],
        storedObs: negativeEncounter.obs,
      });

      await handlePictEncounterSaved({
        encounter: negativeEncounter,
        previousEncounter: inconclusiveEncounter,
        patientUuid: 'patient-1',
        pict,
      });

      expect(statusChangeCalls()).toHaveLength(0);
      expect(bookingCalls()).toHaveLength(0);
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'warning', title: 'Check the old retest appointment' }),
      );
    });
  });

  it('completes the latest due retest, marks older due ones missed and leaves later ones', async () => {
    serve({
      appointments: [
        retestAppointment('today', 'Scheduled', '2026-12-10T05:30:00Z'),
        retestAppointment('missed', 'CheckedIn', '2026-11-26T05:30:00Z'),
        retestAppointment('later', 'Scheduled', '2026-12-24T05:30:00Z'),
        retestAppointment('done', 'Completed', '2026-11-12T05:30:00Z'),
        retestAppointment('other-service', 'Scheduled', '2026-12-10T05:30:00Z', 'other-service-uuid'),
      ],
    });

    await handlePictEncounterSaved({ encounter: negativeEncounter, patientUuid: 'patient-1', pict });

    expect(statusChangeCalls().map(([url]) => url)).toEqual([
      expect.stringContaining('/appointments/today/status-change'),
      expect.stringContaining('/appointments/missed/status-change'),
    ]);
    expect(statusChangeCalls()[0][1].body).toEqual(expect.objectContaining({ toStatus: 'Completed' }));
    expect(statusChangeCalls()[1][1].body).toEqual(expect.objectContaining({ toStatus: 'Missed' }));
    expect(bookingCalls()).toHaveLength(0);
    expect(mockShowSnackbar).not.toHaveBeenCalled();
    expect(mutatePictWorklist).toHaveBeenCalled();
  });

  it("on the retest day, completes today's appointment and books the next one for another inconclusive result", async () => {
    serve({ appointments: [retestAppointment('today', 'Scheduled', '2026-12-10T05:30:00Z')] });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(statusChangeCalls()).toHaveLength(1);
    expect(bookingCalls()).toHaveLength(1);
    expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'success' }));
  });

  it('warns when an appointment cannot be closed, and still books the retest', async () => {
    serve({
      appointments: [retestAppointment('today', 'Scheduled', '2026-12-10T05:30:00Z')],
      statusChange: () => {
        throw new Error('Not allowed');
      },
    });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'warning', title: 'Retest appointment not closed' }),
    );
    expect(bookingCalls()).toHaveLength(1);
  });

  it('leaves everything alone when no result was recorded (e.g. consent declined)', async () => {
    await handlePictEncounterSaved({
      encounter: encounterWith(obs(pict.consentConceptUuid, { uuid: pict.consentDeclinedAnswerConceptUuid })),
      patientUuid: 'patient-1',
      pict,
    });

    // Only the saved encounter is read back; no appointment or observation is touched.
    expect(mockOpenmrsFetch.mock.calls.map(([url]) => String(url))).toEqual([
      expect.stringContaining('/encounter/enc-1?v=custom:'),
    ]);
    expect(mockShowSnackbar).not.toHaveBeenCalled();
    expect(mutatePictWorklist).toHaveBeenCalled();
  });

  it('tells the user to book the appointment manually when booking fails', async () => {
    serve({
      booking: () => {
        throw new Error('Server error');
      },
    });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error', title: 'Retest appointment was not booked' }),
    );
    expect(mutatePictWorklist).toHaveBeenCalled();
  });

  it('saves "test done on the same day" from the triage referral', async () => {
    serve({ referrals: [eligibleOn('2026-12-08T07:00:00Z')] });
    const encounter = {
      ...negativeEncounter,
      encounterDatetime: '2026-12-10T09:00:00.000+0000',
    } as unknown as Encounter;

    await handlePictEncounterSaved({ encounter, patientUuid: 'patient-1', pict });

    expect(obsCalls()).toHaveLength(1);
    expect(obsCalls()[0][1].body).toEqual({
      person: 'patient-1',
      encounter: 'enc-1',
      concept: pict.sameDayTestConceptUuid,
      value: pict.sameDayNoAnswerConceptUuid,
      obsDatetime: '2026-12-10T09:00:00.000+0000',
    });
  });

  it('does not save "test done on the same day" when triage did not send the patient, or it is already saved', async () => {
    serve();
    await handlePictEncounterSaved({ encounter: negativeEncounter, patientUuid: 'patient-1', pict });
    expect(obsCalls()).toHaveLength(0);

    serve({ referrals: [eligibleOn('2026-12-10T07:00:00Z')] });
    await handlePictEncounterSaved({
      encounter: encounterWith(
        obs(pict.finalResultConceptUuid, { uuid: pict.negativeConceptUuid }),
        obs(pict.sameDayTestConceptUuid, { uuid: pict.sameDayYesAnswerConceptUuid }),
      ),
      patientUuid: 'patient-1',
      pict,
    });
    expect(obsCalls()).toHaveLength(0);
  });

  it('warns when "test done on the same day" cannot be saved, and still handles appointments', async () => {
    serve({
      referrals: [eligibleOn('2026-12-10T07:00:00Z')],
      obsPost: () => {
        throw new Error('Server error');
      },
    });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'warning', title: 'Same-day testing not recorded' }),
    );
    expect(bookingCalls()).toHaveLength(1);
  });
});

describe('launchPictForm', () => {
  beforeEach(() => jest.clearAllMocks());

  const visit = { uuid: 'visit-1', visitType: { uuid: 'vt-1' } };

  it('opens the PICT form on the active visit, editing today’s encounter when given', async () => {
    mockGetCurrentVisit.mockResolvedValue(visit);
    const savedObs = [obs(pict.finalResultConceptUuid, { uuid: pict.negativeConceptUuid })];
    mockOpenmrsFetch.mockReset();
    mockOpenmrsFetch.mockResolvedValue({ data: { uuid: 'enc-9', obs: savedObs } });

    await launchPictForm({ patientUuid: 'patient-1', pict, encounterUuid: 'enc-9' });

    expect(mockOpenmrsFetch).toHaveBeenCalledWith(expect.stringContaining('/encounter/enc-9?v=custom:'));

    expect(mockLaunchWorkspace2).toHaveBeenCalledWith(
      'clinical-workflow-patient-form-entry-workspace',
      expect.objectContaining({
        formEntryWorkspaceName: pict.formName,
        encounterUuid: 'enc-9',
        form: { visitUuid: 'visit-1', uuid: pict.formUuid, visitTypeUuid: 'vt-1' },
        handlePostResponse: expect.any(Function),
      }),
      expect.objectContaining({ patientUuid: 'patient-1', visitContext: visit }),
    );

    // Saving the edited form compares it with the encounter as it was: a note-only edit touches no appointments.
    const { handlePostResponse } = mockLaunchWorkspace2.mock.calls[0][1];
    mockOpenmrsFetch.mockClear();
    await handlePostResponse(encounterWith(...savedObs));
    expect(mockOpenmrsFetch.mock.calls.filter(([url]) => String(url).includes('appointment'))).toHaveLength(0);
    mockOpenmrsFetch.mockReset();
  });

  it('asks to start a visit when the patient has none, then starts an outpatient visit and opens the form', async () => {
    const dispose = jest.fn();
    mockShowModal.mockReturnValue(dispose);
    mockGetCurrentVisit.mockResolvedValueOnce(undefined).mockResolvedValueOnce(visit);
    mockCreateVisit.mockResolvedValue({ ok: true, data: visit });

    await launchPictForm({
      patientUuid: 'patient-1',
      pict,
      sessionLocationUuid: 'loc-1',
      visitTypeUuid: 'outpatient-visit-type',
    });

    expect(mockLaunchWorkspace2).not.toHaveBeenCalled();
    expect(mockShowModal).toHaveBeenCalledWith(
      'pict-start-visit-modal',
      expect.objectContaining({ patientName: 'Selam Demo' }),
    );

    await mockShowModal.mock.calls[0][1].onStartVisit();

    expect(mockCreateVisit).toHaveBeenCalledWith('patient-1', 'outpatient-visit-type', 'loc-1');
    expect(invalidateVisitCache).toHaveBeenCalledWith('patient-1');
    expect(dispose).toHaveBeenCalled();
    expect(mockLaunchWorkspace2).toHaveBeenCalledWith(
      'clinical-workflow-patient-form-entry-workspace',
      expect.objectContaining({ form: expect.objectContaining({ visitUuid: 'visit-1' }) }),
      expect.anything(),
    );
  });

  it('keeps the dialog open (rejects) when the visit cannot be started', async () => {
    mockShowModal.mockReturnValue(jest.fn());
    mockGetCurrentVisit.mockResolvedValue(undefined);
    mockCreateVisit.mockRejectedValue(new Error('Server error'));

    await launchPictForm({
      patientUuid: 'patient-1',
      pict,
      sessionLocationUuid: 'loc-1',
      visitTypeUuid: 'outpatient-visit-type',
    });

    await expect(mockShowModal.mock.calls[0][1].onStartVisit()).rejects.toThrow('Server error');
    expect(mockLaunchWorkspace2).not.toHaveBeenCalled();
  });

  it('only warns when there is no visit type or location to start a visit with', async () => {
    mockGetCurrentVisit.mockResolvedValue(undefined);

    await launchPictForm({ patientUuid: 'patient-1', pict });

    expect(mockShowModal).not.toHaveBeenCalled();
    expect(mockLaunchWorkspace2).not.toHaveBeenCalled();
    expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'warning' }));
  });
});
