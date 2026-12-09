import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { showModal, useConfig, userHasAccess, useSession } from '@openmrs/esm-framework';
import { Permissions } from '../permission/permissions.constants';
import type { QueueEntry } from '../types';
import { useQueueEntryBillingContext } from './queue-entry-billing-context';
import QueueTableActionsColumn from './queue-table-actions-column.component';
import { useMutateServiceQueueEntries } from './service-queue-entries.resource';
import { useQueueEntryBillingStatus } from './useQueueEntryBillingStatus';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, defaultValue: string) => defaultValue }),
}));

jest.mock('@openmrs/esm-framework', () => ({
  ...jest.requireActual('@openmrs/esm-framework'),
  isDesktop: jest.fn(() => true),
  showModal: jest.fn(),
  showSnackbar: jest.fn(),
  useConfig: jest.fn(),
  useLayoutType: jest.fn(() => 'small-desktop'),
  userHasAccess: jest.fn(),
  useSession: jest.fn(),
}));

jest.mock('./service-queue-entries.resource', () => ({
  useMutateServiceQueueEntries: jest.fn(),
}));

jest.mock('./queue-table-room-action-menu.extension', () => () => <div data-testid="room-action-menu" />);

jest.mock('./queue-entry-billing-context', () => ({
  useQueueEntryBillingContext: jest.fn(),
}));

jest.mock('./useQueueEntryBillingStatus', () => ({
  useQueueEntryBillingStatus: jest.fn(),
}));

describe('QueueTableActionsColumn', () => {
  const waitingEntry = {
    uuid: 'entry-waiting',
    status: { uuid: 'waiting-status-uuid', display: 'Waiting' },
    queue: { uuid: 'queue-1', name: 'OPD 1' },
    visit: { uuid: 'visit-1', attributes: [] },
  } as unknown as QueueEntry;

  const inServiceEntry = {
    uuid: 'entry-in-service',
    status: { uuid: 'in-service-status-uuid', display: 'In Service' },
    queue: { uuid: 'queue-1', name: 'OPD 1' },
    visit: { uuid: 'visit-1', attributes: [] },
  } as unknown as QueueEntry;

  beforeEach(() => {
    jest.clearAllMocks();
    (useSession as jest.Mock).mockReturnValue({ user: { uuid: 'user-1' } });
    (useConfig as jest.Mock).mockReturnValue({
      concepts: { defaultStatusConceptUuid: 'waiting-status-uuid' },
      visitQueueNumberAttributeUuid: 'attr-1',
    });
    (useMutateServiceQueueEntries as jest.Mock).mockReturnValue({ mutateQueueEntries: jest.fn() });
    (useQueueEntryBillingContext as jest.Mock).mockReturnValue({ isCleared: true, message: '' });
    (useQueueEntryBillingStatus as jest.Mock).mockReturnValue({ isCleared: true, message: '' });
  });

  it('shows Move in overflow menu for waiting entry when user has Manage Queue Entries privilege', () => {
    (userHasAccess as jest.Mock).mockReturnValue(true);
    render(<QueueTableActionsColumn queueEntry={waitingEntry} />);

    expect(userHasAccess).toHaveBeenCalledWith(Permissions.ManageQueueEntries, { uuid: 'user-1' });
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));

    const moveMenuItem = screen.getByText('Move');
    expect(moveMenuItem).toBeInTheDocument();
    fireEvent.click(moveMenuItem);
    expect(showModal).toHaveBeenCalledWith('ethiopia-move-queue-entry-modal', {
      closeModal: expect.any(Function),
      queueEntry: waitingEntry,
      size: 'sm',
    });
  });

  it('hides Move from overflow menu for waiting entry when user lacks privilege', () => {
    (userHasAccess as jest.Mock).mockReturnValue(false);
    render(<QueueTableActionsColumn queueEntry={waitingEntry} />);

    fireEvent.click(screen.getByRole('button', { name: 'Options' }));

    expect(screen.queryByText('Move')).not.toBeInTheDocument();
    expect(screen.getByText('Transition')).toBeInTheDocument();
  });

  it('promotes Move as fallback action button for non-waiting entry when user has privilege', () => {
    (userHasAccess as jest.Mock).mockReturnValue(true);
    render(<QueueTableActionsColumn queueEntry={inServiceEntry} />);

    expect(screen.getByRole('button', { name: 'Move' })).toBeInTheDocument();
  });

  it('does not promote or show Move for non-waiting entry when user lacks privilege', () => {
    (userHasAccess as jest.Mock).mockReturnValue(false);
    render(<QueueTableActionsColumn queueEntry={inServiceEntry} />);

    expect(screen.queryByRole('button', { name: 'Move' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Transition' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.queryByText('Move')).not.toBeInTheDocument();
  });
});
