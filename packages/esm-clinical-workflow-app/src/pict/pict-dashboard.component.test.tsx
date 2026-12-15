import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useConfig, useSession } from '@openmrs/esm-framework';
import PictDashboard from './pict-dashboard.component';
import { launchPictForm } from './pict-form';
import { type PictWorklistRow, usePictWorklist } from './pict.resource';

jest.mock('@openmrs/esm-framework', () => ({
  ...jest.requireActual('@openmrs/esm-framework'),
  useConfig: jest.fn(),
  useSession: jest.fn(),
  ConfigurableLink: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
  LaboratoryPictogram: () => null,
  formatTime: jest.fn(() => '09:15'),
  formatDate: jest.fn(() => '24-Dec-2026'),
  age: jest.fn(() => '36 yrs'),
  ExtensionSlot: ({ name, state }: { name: string; state: { selectPatientAction: (uuid: string) => void } }) => (
    <div data-testid={name}>
      <button onClick={() => state.selectPatientAction('p2')}>Select patient p2</button>
      <button onClick={() => state.selectPatientAction('p-new')}>Select new patient</button>
    </div>
  ),
}));

jest.mock('./pict.resource', () => ({
  usePictWorklist: jest.fn(),
}));

jest.mock('./pict-form', () => ({
  launchPictForm: jest.fn(),
}));

const mockUsePictWorklist = usePictWorklist as jest.Mock;
const pict = { formUuid: 'pict-form' };

const row = (overrides: Partial<PictWorklistRow>): PictWorklistRow => ({
  patientUuid: 'p1',
  name: 'Abebe Kebede',
  identifier: 'MRN-1',
  gender: 'male',
  birthDate: '1990-01-01',
  source: 'eligible',
  triagedAt: '2026-12-10T09:15:00Z',
  status: 'pending',
  ...overrides,
});

describe('PictDashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useConfig as jest.Mock).mockReturnValue({ pict, visitTypeUuid: 'outpatient-visit-type' });
    (useSession as jest.Mock).mockReturnValue({ sessionLocation: { uuid: 'loc-1' } });
  });

  it('lists patients with their status and counts', () => {
    mockUsePictWorklist.mockReturnValue({
      rows: [
        row({}),
        row({
          patientUuid: 'p2',
          name: 'Sara Tesfaye',
          identifier: 'MRN-2',
          status: 'negative',
          pictEncounterUuid: 'e2',
        }),
        row({
          patientUuid: 'p3',
          name: 'Retest Person',
          identifier: 'MRN-3',
          source: 'retest',
          triagedAt: undefined,
          status: 'inconclusive',
          retestDate: '2026-12-24',
          pictEncounterUuid: 'e3',
        }),
        row({
          patientUuid: 'p4',
          name: 'Pos Person',
          source: 'requested',
          status: 'positive',
          pictEncounterUuid: 'e4',
        }),
        row({
          patientUuid: 'p5',
          name: 'Walk In',
          source: 'walkIn',
          triagedAt: undefined,
          status: 'negative',
          pictEncounterUuid: 'e5',
        }),
      ],
      isLoading: false,
    });

    render(<PictDashboard />);

    expect(screen.getByRole('heading', { name: 'PICT Corner' })).toBeInTheDocument();
    expect(screen.getByText('5 patients · 1 waiting · 4 tested')).toBeInTheDocument();
    expect(screen.getByText('Abebe Kebede')).toBeInTheDocument();
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(screen.getAllByText('Negative')).toHaveLength(2);
    expect(screen.getByText('Inconclusive')).toBeInTheDocument();
    expect(screen.getByText('Retest on 24-Dec-2026')).toBeInTheDocument();
    expect(screen.getByText('Positive')).toBeInTheDocument();
    expect(screen.getAllByText('Triage, 09:15')).toHaveLength(2);
    expect(screen.getByText('Triage (wants test), 09:15')).toBeInTheDocument();
    expect(screen.getByText('Retest appointment')).toBeInTheDocument();
    expect(screen.getByText('PICT corner (on request)')).toBeInTheDocument();
  });

  it('opens a new PICT form for a waiting patient and edits the existing one otherwise', async () => {
    const user = userEvent.setup();
    mockUsePictWorklist.mockReturnValue({
      rows: [row({}), row({ patientUuid: 'p2', name: 'Sara', status: 'negative', pictEncounterUuid: 'e2' })],
      isLoading: false,
    });

    render(<PictDashboard />);

    await user.click(screen.getByRole('button', { name: /fill pict form/i }));
    expect(launchPictForm).toHaveBeenCalledWith({
      patientUuid: 'p1',
      pict,
      encounterUuid: undefined,
      sessionLocationUuid: 'loc-1',
      visitTypeUuid: 'outpatient-visit-type',
    });

    await user.click(screen.getByRole('button', { name: /edit pict form/i }));
    expect(launchPictForm).toHaveBeenLastCalledWith(
      expect.objectContaining({ patientUuid: 'p2', encounterUuid: 'e2' }),
    );
  });

  it('opens the PICT form for any patient found through patient search', async () => {
    const user = userEvent.setup();
    mockUsePictWorklist.mockReturnValue({
      rows: [row({}), row({ patientUuid: 'p2', name: 'Sara', status: 'negative', pictEncounterUuid: 'e2' })],
      isLoading: false,
    });

    render(<PictDashboard />);
    expect(screen.getByTestId('patient-search-bar-slot')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Select new patient' }));
    expect(launchPictForm).toHaveBeenLastCalledWith({
      patientUuid: 'p-new',
      pict,
      encounterUuid: undefined,
      sessionLocationUuid: 'loc-1',
      visitTypeUuid: 'outpatient-visit-type',
    });

    // A patient already tested today edits today's form instead of starting a second one.
    await user.click(screen.getByRole('button', { name: 'Select patient p2' }));
    expect(launchPictForm).toHaveBeenLastCalledWith(
      expect.objectContaining({ patientUuid: 'p2', encounterUuid: 'e2' }),
    );
  });

  it('filters by name or identifier', async () => {
    const user = userEvent.setup();
    mockUsePictWorklist.mockReturnValue({
      rows: [row({}), row({ patientUuid: 'p2', name: 'Sara Tesfaye', identifier: 'MRN-2' })],
      isLoading: false,
    });

    render(<PictDashboard />);
    await user.type(screen.getByRole('searchbox'), 'mrn-2');

    expect(screen.queryByText('Abebe Kebede')).not.toBeInTheDocument();
    expect(screen.getByText('Sara Tesfaye')).toBeInTheDocument();
  });

  it('shows an empty state when nobody was sent today', () => {
    mockUsePictWorklist.mockReturnValue({ rows: [], isLoading: false });

    render(<PictDashboard />);

    expect(screen.getByText('No patients have been sent for HIV testing today.')).toBeInTheDocument();
  });

  it('shows an error when the list cannot be loaded', () => {
    mockUsePictWorklist.mockReturnValue({ rows: [], isLoading: false, error: new Error('Network down') });

    render(<PictDashboard />);

    expect(screen.getByText('Could not load the PICT list')).toBeInTheDocument();
    expect(screen.getByText('Network down')).toBeInTheDocument();
  });
});
