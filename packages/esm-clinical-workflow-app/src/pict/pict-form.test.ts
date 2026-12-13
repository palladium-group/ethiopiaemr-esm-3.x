import { type Encounter, launchWorkspace2, openmrsFetch, showModal, showSnackbar } from '@openmrs/esm-framework';
import { configSchema, type PictConfig } from '../config-schema';
import { createVisitForPatient, getCurrentVisitForPatient, invalidateVisitCache } from '../triage/triage.resource';
import {
  buildRetestAppointmentTimes,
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

describe('handlePictEncounterSaved', () => {
  // "Today" is 10 Dec 2026, so the 24 Dec retest is in the future.
  beforeAll(() => jest.useFakeTimers({ now: new Date('2026-12-10T09:00:00Z'), advanceTimers: true }));
  afterAll(() => jest.useRealTimers());
  beforeEach(() => jest.clearAllMocks());

  const retestAppointment = (uuid: string, status: string, start: string, serviceUuid?: string) => ({
    uuid,
    status,
    startDateTime: Date.parse(start),
    service: { uuid: serviceUuid ?? pict.retestAppointmentServiceUuid },
  });

  const statusChangeCalls = () => mockOpenmrsFetch.mock.calls.filter(([url]) => String(url).includes('/status-change'));
  const bookingCalls = () => mockOpenmrsFetch.mock.calls.filter(([url]) => String(url).endsWith('/appointment'));

  it('books a PICT retest appointment for an inconclusive result', async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: { uuid: 'appt-1' } });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(mockOpenmrsFetch).toHaveBeenCalledTimes(2);
    const [url, request] = mockOpenmrsFetch.mock.calls[1];
    expect(url).toContain('/appointment');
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

  it('does not book a second appointment when a later one is already scheduled', async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({
      data: [
        retestAppointment('old', 'Cancelled', '2026-11-20T08:30:00Z'),
        retestAppointment('appt-1', 'Scheduled', '2026-12-24T08:30:00Z'),
      ],
    });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(mockOpenmrsFetch).toHaveBeenCalledTimes(1);
    expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'info' }));
    expect(mutatePictWorklist).toHaveBeenCalled();
  });

  it('completes open retest appointments due today or earlier and leaves later ones', async () => {
    mockOpenmrsFetch.mockImplementation(async (url: string) =>
      url.includes('/appointments/search')
        ? {
            data: [
              retestAppointment('today', 'Scheduled', '2026-12-10T05:30:00Z'),
              retestAppointment('missed', 'CheckedIn', '2026-11-26T05:30:00Z'),
              retestAppointment('later', 'Scheduled', '2026-12-24T05:30:00Z'),
              retestAppointment('done', 'Completed', '2026-11-12T05:30:00Z'),
              retestAppointment('other-service', 'Scheduled', '2026-12-10T05:30:00Z', 'other-service-uuid'),
            ],
          }
        : { data: {} },
    );

    await handlePictEncounterSaved({
      encounter: encounterWith(obs(pict.finalResultConceptUuid, { uuid: pict.negativeConceptUuid })),
      patientUuid: 'patient-1',
      pict,
    });

    expect(statusChangeCalls().map(([url]) => url)).toEqual([
      expect.stringContaining('/appointments/today/status-change'),
      expect.stringContaining('/appointments/missed/status-change'),
    ]);
    expect(statusChangeCalls()[0][1].body).toEqual(expect.objectContaining({ toStatus: 'Completed' }));
    expect(bookingCalls()).toHaveLength(0);
    expect(mockShowSnackbar).not.toHaveBeenCalled();
    expect(mutatePictWorklist).toHaveBeenCalled();
    mockOpenmrsFetch.mockReset();
  });

  it("on the retest day, completes today's appointment and books the next one for another inconclusive result", async () => {
    mockOpenmrsFetch.mockImplementation(async (url: string) =>
      url.includes('/appointments/search')
        ? { data: [retestAppointment('today', 'Scheduled', '2026-12-10T05:30:00Z')] }
        : { data: { uuid: 'new-appt' } },
    );

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(statusChangeCalls()).toHaveLength(1);
    expect(bookingCalls()).toHaveLength(1);
    expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'success' }));
    mockOpenmrsFetch.mockReset();
  });

  it('warns when an appointment cannot be closed, and still books the retest', async () => {
    mockOpenmrsFetch.mockImplementation(async (url: string) => {
      if (url.includes('/appointments/search')) {
        return { data: [retestAppointment('today', 'Scheduled', '2026-12-10T05:30:00Z')] };
      }
      if (url.includes('/status-change')) {
        throw new Error('Not allowed');
      }
      return { data: { uuid: 'new-appt' } };
    });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'warning', title: 'Retest appointment not closed' }),
    );
    expect(bookingCalls()).toHaveLength(1);
    mockOpenmrsFetch.mockReset();
  });

  it('leaves appointments alone when no result was recorded (e.g. consent declined)', async () => {
    await handlePictEncounterSaved({
      encounter: encounterWith(obs(pict.consentConceptUuid, { uuid: pict.consentDeclinedAnswerConceptUuid })),
      patientUuid: 'patient-1',
      pict,
    });

    expect(mockOpenmrsFetch).not.toHaveBeenCalled();
    expect(mockShowSnackbar).not.toHaveBeenCalled();
    expect(mutatePictWorklist).toHaveBeenCalled();
  });

  it('tells the user to book the appointment manually when booking fails', async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({ data: [] }).mockRejectedValueOnce(new Error('Server error'));

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'error', title: 'Retest appointment was not booked' }),
    );
    expect(mutatePictWorklist).toHaveBeenCalled();
  });
});

describe('launchPictForm', () => {
  beforeEach(() => jest.clearAllMocks());

  const visit = { uuid: 'visit-1', visitType: { uuid: 'vt-1' } };

  it('opens the PICT form on the active visit, editing today’s encounter when given', async () => {
    mockGetCurrentVisit.mockResolvedValue(visit);

    await launchPictForm({ patientUuid: 'patient-1', pict, encounterUuid: 'enc-9' });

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
