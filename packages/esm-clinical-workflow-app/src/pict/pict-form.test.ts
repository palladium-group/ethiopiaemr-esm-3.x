import { type Encounter, launchWorkspace2, openmrsFetch, showSnackbar } from '@openmrs/esm-framework';
import { configSchema, type PictConfig } from '../config-schema';
import { getCurrentVisitForPatient } from '../triage/triage.resource';
import {
  buildRetestAppointmentTimes,
  getInconclusiveRetestDate,
  handlePictEncounterSaved,
  launchPictForm,
} from './pict-form';
import { mutatePictWorklist } from './pict.resource';

jest.mock('@openmrs/esm-framework', () => ({
  ...jest.requireActual('@openmrs/esm-framework'),
  fetchCurrentPatient: jest.fn().mockResolvedValue({ id: 'patient-1' }),
  formatDate: jest.fn((date: Date) => date.toISOString().slice(0, 10)),
  launchWorkspace2: jest.fn(),
  openmrsFetch: jest.fn(),
  showSnackbar: jest.fn(),
  translateFrom: jest.fn((_module: string, _key: string, fallback: string) => fallback),
}));

jest.mock('../triage/triage.resource', () => ({
  getCurrentVisitForPatient: jest.fn(),
}));

jest.mock('./pict.resource', () => ({
  mutatePictWorklist: jest.fn(),
}));

const mockOpenmrsFetch = openmrsFetch as jest.Mock;
const mockShowSnackbar = showSnackbar as jest.Mock;
const mockLaunchWorkspace2 = launchWorkspace2 as jest.Mock;
const mockGetCurrentVisit = getCurrentVisitForPatient as jest.Mock;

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
  beforeEach(() => jest.clearAllMocks());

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

  it('does not book a second appointment when one is already scheduled', async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({
      data: [
        { uuid: 'old', status: 'Cancelled', service: { uuid: pict.retestAppointmentServiceUuid } },
        {
          uuid: 'appt-1',
          status: 'Scheduled',
          startDateTime: Date.parse('2026-12-24T08:30:00Z'),
          service: { uuid: pict.retestAppointmentServiceUuid },
        },
      ],
    });

    await handlePictEncounterSaved({ encounter: inconclusiveEncounter, patientUuid: 'patient-1', pict });

    expect(mockOpenmrsFetch).toHaveBeenCalledTimes(1);
    expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'info' }));
    expect(mutatePictWorklist).toHaveBeenCalled();
  });

  it('only refreshes the list for other results', async () => {
    await handlePictEncounterSaved({
      encounter: encounterWith(obs(pict.finalResultConceptUuid, { uuid: pict.negativeConceptUuid })),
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

  it('warns instead of opening the form when the patient has no active visit', async () => {
    mockGetCurrentVisit.mockResolvedValue(undefined);

    await launchPictForm({ patientUuid: 'patient-1', pict });

    expect(mockLaunchWorkspace2).not.toHaveBeenCalled();
    expect(mockShowSnackbar).toHaveBeenCalledWith(expect.objectContaining({ kind: 'warning' }));
  });
});
