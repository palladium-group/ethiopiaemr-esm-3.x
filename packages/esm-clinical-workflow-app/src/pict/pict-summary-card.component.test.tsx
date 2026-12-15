import React from 'react';
import { render, screen } from '@testing-library/react';
import PictSummaryCard from './pict-summary-card.component';
import { usePatientPictHistory } from './pict.resource';

jest.mock('@openmrs/esm-framework', () => ({
  ...jest.requireActual('@openmrs/esm-framework'),
  formatDate: jest.fn((date: Date) => date.toISOString().slice(0, 10)),
}));

jest.mock('@openmrs/esm-patient-common-lib', () => ({
  CardHeader: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <h4>{title}</h4>
      {children}
    </div>
  ),
  EmptyState: ({ headerTitle, displayText }: { headerTitle: string; displayText: string }) => (
    <div>
      <h4>{headerTitle}</h4>
      <p>{`No ${displayText}`}</p>
    </div>
  ),
  ErrorState: ({ headerTitle }: { headerTitle: string }) => (
    <div>
      <h4>{headerTitle}</h4>
      <p>Error</p>
    </div>
  ),
}));

jest.mock('./pict.resource', () => ({
  usePatientPictHistory: jest.fn(),
}));

const mockUsePatientPictHistory = usePatientPictHistory as jest.Mock;

describe('PictSummaryCard', () => {
  it('lists the PICT results with the retest date and who recorded them', () => {
    mockUsePatientPictHistory.mockReturnValue({
      history: [
        {
          encounterUuid: 'e2',
          date: '2026-12-10T10:00:00Z',
          status: 'inconclusive',
          retestDate: '2026-12-24T00:00:00Z',
          provider: 'Dr. Abebe',
        },
        { encounterUuid: 'e1', date: '2026-03-02T10:00:00Z', status: 'negative', provider: 'Dr. Sara' },
      ],
      isLoading: false,
    });

    render(<PictSummaryCard patientUuid="p1" />);

    expect(mockUsePatientPictHistory).toHaveBeenCalledWith('p1');
    expect(screen.getByRole('heading', { name: 'HIV testing (PICT)' })).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent('2026-12-10InconclusiveRetest on 2026-12-24Dr. Abebe');
    expect(rows[2]).toHaveTextContent('2026-03-02NegativeDr. Sara');
  });

  it('shows an empty state when the patient has no PICT records', () => {
    mockUsePatientPictHistory.mockReturnValue({ history: [], isLoading: false });

    render(<PictSummaryCard patientUuid="p1" />);

    expect(screen.getByText('No HIV test records')).toBeInTheDocument();
  });

  it('shows an error state when loading fails', () => {
    mockUsePatientPictHistory.mockReturnValue({ history: [], isLoading: false, error: new Error('boom') });

    render(<PictSummaryCard patientUuid="p1" />);

    expect(screen.getByText('Error')).toBeInTheDocument();
  });
});
