import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CreateQueueEntryWorkspace from './create-queue-entry.workspace';
import {
  useConfig,
  useSession,
  usePatient,
  useVisit,
  showSnackbar,
  type Visit,
  type Patient,
} from '@openmrs/esm-framework';
import { useQueueLocations, useQueuePriorities, useQueues, useMutateQueueEntries } from '../queue-entries.resource';
import { postAtomicQueueAssignment, useActivePatientQueueEntries } from '../../triage/triage-queue-assignment.resource';

jest.mock('@openmrs/esm-framework', () => ({
  ...jest.requireActual('@openmrs/esm-framework'),
  showSnackbar: jest.fn(),
  useConfig: jest.fn(),
  useSession: jest.fn(),
  usePatient: jest.fn(),
  useVisit: jest.fn(),
  getPatientName: jest.fn(() => 'John Doe'),
  PatientPhoto: () => <div data-testid="patient-photo" />,
  PatientBannerPatientInfo: () => <div data-testid="patient-info">John Doe</div>,
  PatientBannerContactDetails: () => <div data-testid="patient-contact">Contact Details</div>,
  PatientBannerToggleContactDetailsButton: () => <button type="button">Toggle</button>,
}));

jest.mock('../queue-entries.resource', () => ({
  ...jest.requireActual('../queue-entries.resource'),
  useMutateQueueEntries: jest.fn(),
  useQueueLocations: jest.fn(),
  useQueuePriorities: jest.fn(),
  useQueues: jest.fn(),
}));

jest.mock('../../triage/triage-queue-assignment.resource', () => ({
  ...jest.requireActual('../../triage/triage-queue-assignment.resource'),
  getErrorMessage: jest.fn((e) => e?.message ?? 'Error'),
  isDuplicateQueueEntryError: jest.fn(() => false),
  postAtomicQueueAssignment: jest.fn(),
  useActivePatientQueueEntries: jest.fn(),
}));

const mockUseConfig = useConfig as jest.Mock;
const mockUseSession = useSession as jest.Mock;
const mockUsePatient = usePatient as jest.Mock;
const mockUseVisit = useVisit as jest.Mock;
const mockUseQueueLocations = useQueueLocations as jest.Mock;
const mockUseQueuePriorities = useQueuePriorities as jest.Mock;
const mockUseQueues = useQueues as jest.Mock;
const mockUseMutateQueueEntries = useMutateQueueEntries as jest.Mock;
const mockUseActivePatientQueueEntries = useActivePatientQueueEntries as jest.Mock;
const mockPostAtomicQueueAssignment = postAtomicQueueAssignment as jest.Mock;
const mockShowSnackbar = showSnackbar as jest.Mock;

const mockPatient: Patient = {
  id: 'patient-789',
  name: [{ given: ['John'], family: 'Doe' }],
} as unknown as Patient;

const mockVisit: Visit = {
  uuid: 'visit-123',
  patient: { uuid: 'patient-789' },
  attributes: [],
} as unknown as Visit;

describe('CreateQueueEntryWorkspace', () => {
  const closeWorkspace = jest.fn();
  const launchChildWorkspace = jest.fn();
  const mutateQueueEntries = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();

    mockUseSession.mockReturnValue({ sessionLocation: { uuid: 'loc-session' } });
    mockUsePatient.mockReturnValue({ patient: mockPatient, isLoading: false });
    mockUseVisit.mockReturnValue({ activeVisit: mockVisit, isLoading: false, error: null });
    mockUseMutateQueueEntries.mockReturnValue({ mutateQueueEntries });
    mockUseActivePatientQueueEntries.mockReturnValue({
      activeQueueEntries: [],
      activeQueueDisplay: null,
      isLoading: false,
    });
    mockPostAtomicQueueAssignment.mockResolvedValue({
      data: { queueEntry: { uuid: 'qe-new' }, removedQueueEntries: [] },
    });

    mockUseConfig.mockImplementation((opts?: { externalModuleName?: string }) => {
      if (opts?.externalModuleName === '@openmrs/esm-service-queues-app') {
        return {
          visitQueueNumberAttributeUuid: 'attr-queue-number',
          concepts: {
            defaultStatusConceptUuid: 'status-default-uuid',
            defaultPriorityConceptUuid: 'priority-normal-uuid',
            emergencyPriorityConceptUuid: 'priority-emergency-uuid',
            priorityConceptSetUuid: 'priority-concept-set-uuid',
          },
        };
      }
      return {
        assignedQueueVisitAttributeTypeUuid: 'attr-assigned-queue-uuid',
        triageVisitAttributeTypeUuid: 'attr-triage-uuid',
        emergencyLocationTags: ['Emergency'],
        emergencyLocationTagUuid: 'aa045812-4237-450e-8443-6294587323e8',
        queueLocationTagName: 'queue location',
      };
    });

    mockUseQueuePriorities.mockReturnValue({
      priorities: [
        { uuid: 'priority-normal-uuid', display: 'Normal' },
        { uuid: 'priority-urgent-uuid', display: 'Urgent' },
        { uuid: 'priority-emergency-uuid', display: 'Emergency' },
      ],
      isLoadingQueuePriorities: false,
    });

    mockUseQueueLocations.mockImplementation((tag: string) => {
      if (tag === 'Emergency') {
        return {
          queueLocations: [{ id: 'loc-em-1', name: 'Emergency Room' }],
          isLoading: false,
        };
      }
      return {
        queueLocations: [{ id: 'loc-norm-1', name: 'General OPD Room' }],
        isLoading: false,
      };
    });

    mockUseQueues.mockImplementation((locationUuid?: string) => {
      if (locationUuid === 'loc-em-1') {
        return {
          queues: [{ uuid: 'queue-em-service', display: 'Emergency Service', name: 'Emergency Service' }],
          isLoading: false,
        };
      }
      if (locationUuid === 'loc-norm-1') {
        return {
          queues: [
            { uuid: 'queue-norm-service', display: 'General Doctor Service', name: 'General Doctor Service' },
            { uuid: 'queue-special-service', display: 'Specialist Service', name: 'Specialist Service' },
          ],
          isLoading: false,
        };
      }
      return { queues: [], isLoading: false };
    });
  });

  it('starts from Priority selection and defaults to Normal priority with queue location tag', async () => {
    render(
      <CreateQueueEntryWorkspace
        closeWorkspace={closeWorkspace}
        launchChildWorkspace={launchChildWorkspace}
        workspaceProps={{ selectedPatientUuid: 'patient-789' }}
      />,
    );

    // Priority selection is visible
    expect(screen.getByText('Priority')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Normal' })).toBeChecked();

    // Location requested with 'queue location'
    expect(mockUseQueueLocations).toHaveBeenCalledWith('queue location');

    // Click location dropdown to see regular queue locations
    fireEvent.click(screen.getByRole('button', { name: /select a queue location/i }));
    expect(screen.getByText('General OPD Room')).toBeInTheDocument();
    expect(screen.queryByText('Emergency Room')).not.toBeInTheDocument();
  });

  it('switches to emergency locations when emergency priority is selected in service queue workflow', async () => {
    render(
      <CreateQueueEntryWorkspace
        closeWorkspace={closeWorkspace}
        launchChildWorkspace={launchChildWorkspace}
        workspaceProps={{ selectedPatientUuid: 'patient-789' }}
      />,
    );

    // Select emergency priority
    fireEvent.click(screen.getByRole('radio', { name: 'Emergency' }));

    await waitFor(() => {
      expect(mockUseQueueLocations).toHaveBeenCalledWith('Emergency');
    });

    // Location dropdown now contains emergency locations
    fireEvent.click(screen.getByRole('button', { name: /select a queue location/i }));
    expect(screen.getByText('Emergency Room')).toBeInTheDocument();
    expect(screen.queryByText('General OPD Room')).not.toBeInTheDocument();
  });

  it('allows completing queue entry with pre-selected service queue from service queue page', async () => {
    render(
      <CreateQueueEntryWorkspace
        closeWorkspace={closeWorkspace}
        launchChildWorkspace={launchChildWorkspace}
        workspaceProps={{
          selectedPatientUuid: 'patient-789',
          currentServiceQueueUuid: 'queue-special-service',
        }}
      />,
    );

    // Select location
    fireEvent.click(screen.getByRole('button', { name: /select a queue location/i }));
    fireEvent.click(screen.getByRole('option', { name: /general opd room/i }));

    // Service dropdown should appear and pre-select queue-special-service
    await waitFor(() => {
      const select = screen.getByRole('combobox') as HTMLSelectElement;
      expect(select.value).toBe('queue-special-service');
    });

    // Submit
    const submitBtn = screen.getByRole('button', { name: /add patient to queue/i });
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockPostAtomicQueueAssignment).toHaveBeenCalledWith({
        visitUuid: 'visit-123',
        queueUuid: 'queue-special-service',
        patientUuid: 'patient-789',
        priorityUuid: 'priority-normal-uuid',
        statusUuid: 'status-default-uuid',
        sortWeight: 0, // Normal priority
        locationUuid: 'loc-norm-1',
        visitQueueNumberAttributeTypeUuid: 'attr-queue-number',
        assignedQueueVisitAttributeTypeUuid: 'attr-assigned-queue-uuid',
        idempotencyKey: expect.any(String),
        expectedActiveQueueEntryUuids: [],
      });
      expect(closeWorkspace).toHaveBeenCalledWith({ closeWindow: true, discardUnsavedChanges: true });
    });
  });

  it('submits with sortWeight = 1 when emergency priority is chosen', async () => {
    render(
      <CreateQueueEntryWorkspace
        closeWorkspace={closeWorkspace}
        launchChildWorkspace={launchChildWorkspace}
        workspaceProps={{ selectedPatientUuid: 'patient-789' }}
      />,
    );

    // Select emergency priority
    fireEvent.click(screen.getByRole('radio', { name: 'Emergency' }));

    // Select emergency location
    fireEvent.click(screen.getByRole('button', { name: /select a queue location/i }));
    fireEvent.click(screen.getByRole('option', { name: /emergency room/i }));

    // Select emergency service
    await waitFor(() => {
      expect(screen.getByRole('combobox')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'queue-em-service' } });

    // Submit
    fireEvent.click(screen.getByRole('button', { name: /add patient to queue/i }));

    await waitFor(() => {
      expect(mockPostAtomicQueueAssignment).toHaveBeenCalledWith({
        visitUuid: 'visit-123',
        queueUuid: 'queue-em-service',
        patientUuid: 'patient-789',
        priorityUuid: 'priority-emergency-uuid',
        statusUuid: 'status-default-uuid',
        sortWeight: 1, // Emergency sortWeight
        locationUuid: 'loc-em-1',
        visitQueueNumberAttributeTypeUuid: 'attr-queue-number',
        assignedQueueVisitAttributeTypeUuid: 'attr-assigned-queue-uuid',
        idempotencyKey: expect.any(String),
        expectedActiveQueueEntryUuids: [],
      });
    });
  });

  it('warns and submits an atomic reassignment request when patient is already in an active queue', async () => {
    const existingEntry = {
      uuid: 'qe-existing-1',
      startedAt: '2026-12-10T08:00:00.000Z',
      endedAt: null,
      queue: {
        uuid: 'queue-norm-service',
        name: 'General Doctor Service',
        location: { uuid: 'loc-norm-1', name: 'General OPD Room' },
      },
    };
    mockUseActivePatientQueueEntries.mockReturnValue({
      activeQueueEntries: [existingEntry],
      activeQueueDisplay: 'General Doctor Service (General OPD Room)',
      isLoading: false,
    });
    mockPostAtomicQueueAssignment.mockResolvedValue({
      data: { queueEntry: { uuid: 'qe-new' }, removedQueueEntries: [existingEntry] },
    });

    render(
      <CreateQueueEntryWorkspace
        closeWorkspace={closeWorkspace}
        launchChildWorkspace={launchChildWorkspace}
        workspaceProps={{ selectedPatientUuid: 'patient-789' }}
      />,
    );

    expect(screen.getByText('Patient is already in a queue')).toBeInTheDocument();
    expect(screen.getByText(/currently assigned to general doctor service \(general opd room\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Emergency' }));
    fireEvent.click(screen.getByRole('button', { name: /select a queue location/i }));
    fireEvent.click(screen.getByRole('option', { name: /emergency room/i }));

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'queue-em-service' } });

    fireEvent.click(screen.getByRole('button', { name: /reassign patient to queue/i }));

    await waitFor(() => {
      expect(mockPostAtomicQueueAssignment).toHaveBeenCalledTimes(1);
      expect(mockPostAtomicQueueAssignment).toHaveBeenCalledWith(
        expect.objectContaining({
          idempotencyKey: expect.any(String),
          expectedActiveQueueEntryUuids: ['qe-existing-1'],
        }),
      );
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'success',
          title: 'Patient reassigned to queue',
        }),
      );
      expect(closeWorkspace).toHaveBeenCalledWith({ closeWindow: true, discardUnsavedChanges: true });
    });
  });

  it('refreshes queue entries, shows a warning, and keeps workspace open on 409 conflict', async () => {
    const existingEntry = {
      uuid: 'qe-existing-1',
      startedAt: '2026-12-10T08:00:00.000Z',
      endedAt: null,
      queue: {
        uuid: 'queue-norm-service',
        name: 'General Doctor Service',
        location: { uuid: 'loc-norm-1', name: 'General OPD Room' },
      },
    };
    mockUseActivePatientQueueEntries.mockReturnValue({
      activeQueueEntries: [existingEntry],
      activeQueueDisplay: 'General Doctor Service (General OPD Room)',
      isLoading: false,
    });
    mockPostAtomicQueueAssignment
      .mockRejectedValueOnce({ response: { status: 409 }, message: 'Active queue changed' })
      .mockResolvedValueOnce({
        data: { queueEntry: { uuid: 'qe-new' }, removedQueueEntries: [existingEntry] },
      });

    render(
      <CreateQueueEntryWorkspace
        closeWorkspace={closeWorkspace}
        launchChildWorkspace={launchChildWorkspace}
        workspaceProps={{ selectedPatientUuid: 'patient-789' }}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Emergency' }));
    fireEvent.click(screen.getByRole('button', { name: /select a queue location/i }));
    fireEvent.click(screen.getByRole('option', { name: /emergency room/i }));

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'queue-em-service' } });

    fireEvent.click(screen.getByRole('button', { name: /reassign patient to queue/i }));

    await waitFor(() => {
      expect(mutateQueueEntries).toHaveBeenCalledTimes(1);
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'warning',
          title: 'Queue assignment changed',
        }),
      );
      expect(closeWorkspace).not.toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole('button', { name: /reassign patient to queue/i }));

    await waitFor(() => {
      expect(mockPostAtomicQueueAssignment).toHaveBeenCalledTimes(2);
      expect(closeWorkspace).toHaveBeenCalledWith({ closeWindow: true, discardUnsavedChanges: true });
    });

    expect(mockPostAtomicQueueAssignment.mock.calls[1][0].idempotencyKey).not.toBe(
      mockPostAtomicQueueAssignment.mock.calls[0][0].idempotencyKey,
    );
  });
});
