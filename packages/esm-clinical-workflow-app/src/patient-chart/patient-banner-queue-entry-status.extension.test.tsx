import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  detach,
  getExtensionNameFromId,
  getGlobalStore,
  showModal,
  useConfig,
  userHasAccess,
  useSession,
  useVisit,
} from '@openmrs/esm-framework';
import { Permissions } from '../permission/permissions.constants';
import type { QueueEntry } from '../types';
import { useActiveQueueEntry } from './finish-service.resource';
import PatientBannerQueueEntryStatus from './patient-banner-queue-entry-status.extension';
import {
  patientBannerTagsSlotName,
  subscribePatientBannerTagsSlotSync,
  upstreamQueueStatusExtensionId,
} from './sync-patient-banner-tags-slot';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, defaultValue: string) => defaultValue }),
}));

jest.mock('@openmrs/esm-framework', () => ({
  ...jest.requireActual('@openmrs/esm-framework'),
  detach: jest.fn(),
  getExtensionNameFromId: jest.fn((id: string) => id.split('#')[0]),
  getGlobalStore: jest.fn(),
  isDesktop: jest.fn(() => true),
  showModal: jest.fn(),
  useConfig: jest.fn(),
  useLayoutType: jest.fn(() => 'small-desktop'),
  userHasAccess: jest.fn(),
  useSession: jest.fn(),
  useVisit: jest.fn(),
}));

jest.mock('./finish-service.resource', () => ({
  useActiveQueueEntry: jest.fn(),
}));

describe('PatientBannerQueueEntryStatus', () => {
  const mockQueueEntry = {
    uuid: 'entry-1',
    queue: { uuid: 'queue-1', name: 'OPD 1', display: 'OPD 1' },
    priority: { uuid: 'prio-1', display: 'Normal' },
    priorityComment: '',
  } as unknown as QueueEntry;

  beforeEach(() => {
    jest.clearAllMocks();
    (useSession as jest.Mock).mockReturnValue({ user: { uuid: 'user-1' } });
    (useVisit as jest.Mock).mockReturnValue({ activeVisit: { uuid: 'visit-1' } });
    (useConfig as jest.Mock).mockImplementation((opts?: { externalModuleName?: string }) =>
      opts?.externalModuleName === '@openmrs/esm-service-queues-app'
        ? { priorityConfigs: [{ conceptUuid: 'prio-1', color: 'green' }] }
        : { finishedServiceQueueStatusUuid: 'finished-status-uuid' },
    );
    (useActiveQueueEntry as jest.Mock).mockReturnValue({ queueEntry: mockQueueEntry });
  });

  it('returns null without fetching when not rendered in patient-chart (e.g. MRU patient card)', () => {
    (userHasAccess as jest.Mock).mockReturnValue(true);
    const { container } = render(<PatientBannerQueueEntryStatus patientUuid="patient-1" renderedFrom="mru" />);
    expect(container).toBeEmptyDOMElement();
    expect(useVisit).toHaveBeenCalledWith(null);
    expect(useActiveQueueEntry).toHaveBeenCalledWith(undefined, 'finished-status-uuid', 'visit-1');
  });

  it('shows queue name, priority, and Move button when user has Manage Queue Entries privilege', () => {
    (userHasAccess as jest.Mock).mockReturnValue(true);
    render(<PatientBannerQueueEntryStatus patientUuid="patient-1" renderedFrom="patient-chart" />);

    expect(userHasAccess).toHaveBeenCalledWith(Permissions.ManageQueueEntries, { uuid: 'user-1' });
    expect(screen.getByText('OPD 1')).toBeInTheDocument();
    expect(screen.getByText('Normal')).toBeInTheDocument();

    const moveButton = screen.getByRole('button', { name: 'Move' });
    fireEvent.click(moveButton);
    expect(showModal).toHaveBeenCalledWith('ethiopia-move-queue-entry-modal', {
      closeModal: expect.any(Function),
      queueEntry: mockQueueEntry,
    });
  });

  it('keeps queue name and priority visible but hides Move button when user lacks privilege', () => {
    (userHasAccess as jest.Mock).mockReturnValue(false);
    render(<PatientBannerQueueEntryStatus patientUuid="patient-1" renderedFrom="patient-chart" />);

    expect(screen.getByText('OPD 1')).toBeInTheDocument();
    expect(screen.getByText('Normal')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move' })).not.toBeInTheDocument();
  });
});

describe('subscribePatientBannerTagsSlotSync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getExtensionNameFromId as jest.Mock).mockImplementation((id: string) => id.split('#')[0]);
  });

  it('detaches upstream queue status extension on startup and on late attach', () => {
    let listener: (() => void) | undefined;
    let state = {
      slots: {
        [patientBannerTagsSlotName]: {
          attachedIds: [upstreamQueueStatusExtensionId, 'queue-patient-info-queue-entry-status-shadow'],
        },
      },
    };
    (getGlobalStore as jest.Mock).mockReturnValue({
      getState: () => state,
      subscribe: jest.fn((cb: () => void) => {
        listener = cb;
        return jest.fn();
      }),
    });

    subscribePatientBannerTagsSlotSync();
    expect(detach).toHaveBeenCalledWith(patientBannerTagsSlotName, upstreamQueueStatusExtensionId);

    (detach as jest.Mock).mockClear();
    state = {
      slots: {
        [patientBannerTagsSlotName]: {
          attachedIds: [`${upstreamQueueStatusExtensionId}#1`, 'queue-patient-info-queue-entry-status-shadow'],
        },
      },
    };
    listener?.();
    expect(detach).toHaveBeenCalledWith(patientBannerTagsSlotName, `${upstreamQueueStatusExtensionId}#1`);
  });
});
