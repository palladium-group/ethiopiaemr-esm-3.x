import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { CbhiMemberSearch } from './CbhiMemberSearch';
import { useCbhiSearch, type CbhiEligibilityMember } from '../hooks/useCbhiSearch';

jest.mock('../hooks/useCbhiSearch', () => {
  const actual = jest.requireActual('../hooks/useCbhiSearch');
  return {
    ...actual,
    useCbhiSearch: jest.fn(),
  };
});

const mockedUseCbhiSearch = useCbhiSearch as jest.Mock;

describe('CbhiMemberSearch', () => {
  const t = ((key: string, defaultValue?: string, opts?: Record<string, unknown>) => {
    let text = defaultValue || key;
    if (opts) {
      Object.entries(opts).forEach(([k, v]) => {
        text = text.replace(`{{${k}}}`, String(v));
      });
    }
    return text;
  }) as any;

  const activeMember: CbhiEligibilityMember = {
    id: 'test-member-active',
    fullName: 'Active Test Member',
    accountNo: 'TEST-ACC-001',
    membershipType: 'PAYING',
    cbhiId: 'TEST-CBHI-001',
    insuredId: 'test-member-active',
    status: 'ACTIVE',
    suspended: false,
  };

  const inactiveMember: CbhiEligibilityMember = {
    id: 'test-member-inactive',
    fullName: 'Inactive Test Member',
    accountNo: 'TEST-ACC-002',
    membershipType: 'PAYING',
    cbhiId: 'TEST-CBHI-002',
    insuredId: 'test-member-inactive',
    status: 'INACTIVE',
    suspended: false,
  };

  const unknownStatusMember: CbhiEligibilityMember = {
    id: 'test-member-unknown',
    fullName: 'Unknown Status Member',
    accountNo: 'TEST-ACC-003',
    membershipType: 'PAYING',
    cbhiId: 'TEST-CBHI-003',
    insuredId: 'test-member-unknown',
    status: null,
    suspended: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('allows selecting an ACTIVE member and blocks inactive and unknown-status members', () => {
    mockedUseCbhiSearch.mockReturnValue({
      results: [activeMember, inactiveMember, unknownStatusMember],
      isLoading: false,
      error: undefined,
    });
    const onMemberSelected = jest.fn();

    render(<CbhiMemberSearch t={t} selectedMember={null} onMemberSelected={onMemberSelected} />);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'TEST-CBHI' } });

    const activeCard = screen.getByRole('button', { name: /^Active Test Member/i });
    const inactiveCard = screen.getByRole('button', { name: /^Inactive Test Member/i });
    const unknownCard = screen.getByRole('button', { name: /^Unknown Status Member/i });

    expect(activeCard).not.toBeDisabled();
    expect(inactiveCard).toBeDisabled();
    expect(unknownCard).toBeDisabled();

    fireEvent.click(inactiveCard);
    fireEvent.click(unknownCard);
    expect(onMemberSelected).not.toHaveBeenCalled();

    fireEvent.click(activeCard);
    expect(onMemberSelected).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'test-member-active',
        cbhiId: 'TEST-CBHI-001',
        status: 'ACTIVE',
        suspended: false,
      }),
    );
  });

  it('displays the top-level CBHI 503 responseBody.message separately from an empty search', () => {
    mockedUseCbhiSearch.mockReturnValue({
      results: [],
      isLoading: false,
      error: {
        status: 503,
        message: 'Service Unavailable',
        responseBody: {
          success: false,
          notFound: false,
          serviceUnavailable: true,
          message: 'CBHI eligibility service is temporarily unavailable',
        },
      },
    });

    render(<CbhiMemberSearch t={t} selectedMember={null} onMemberSelected={jest.fn()} />);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'TEST-CBHI' } });

    expect(screen.getByText(/CBHI eligibility service is temporarily unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText('No CBHI members found')).not.toBeInTheDocument();
  });

  it('displays empty state for a successful search with no matching records', () => {
    mockedUseCbhiSearch.mockReturnValue({
      results: [],
      isLoading: false,
      error: undefined,
    });

    render(<CbhiMemberSearch t={t} selectedMember={null} onMemberSelected={jest.fn()} />);

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'TEST-CBHI' } });

    expect(screen.getByText('No CBHI members found')).toBeInTheDocument();
    expect(screen.queryByText(/CBHI Search Failed/i)).not.toBeInTheDocument();
  });
});
