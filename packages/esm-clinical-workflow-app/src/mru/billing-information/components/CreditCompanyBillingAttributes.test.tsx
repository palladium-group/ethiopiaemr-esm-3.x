import React, { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { openmrsFetch } from '@openmrs/esm-framework';
import { CreditCompanyBillingAttributes } from './CreditCompanyBillingAttributes';
import { useCreditCompanies } from '../hooks/useCreditCompanies';
import { CREDIT_COMPANY_ATTRIBUTE_UUIDS } from '../billing-constants';

jest.mock('../hooks/useCreditCompanies', () => ({
  useCreditCompanies: jest.fn(),
}));

jest.mock('@openmrs/esm-framework', () => ({
  openmrsFetch: jest.fn(),
}));

const mockedOpenmrsFetch = openmrsFetch as jest.Mock;
const mockT = ((key: string, defaultVal: string) => defaultVal || key) as any;

describe('CreditCompanyBillingAttributes', () => {
  const setValueMock = jest.fn();

  const renderWithFreshCache = (ui: React.ReactElement) =>
    render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{ui}</SWRConfig>);

  beforeEach(() => {
    jest.clearAllMocks();
    mockedOpenmrsFetch.mockResolvedValue({ data: [] });
  });

  it('renders dropdown with credit companies from hook and selects company', async () => {
    (useCreditCompanies as jest.Mock).mockReturnValue({
      creditCompanies: [
        {
          uuid: '521ee5c6-b537-42c8-915e-1cf151919d63',
          id: 'CR-2026-014',
          name: 'Ethio Telecom',
        },
      ],
      isLoading: false,
    });

    renderWithFreshCache(
      <CreditCompanyBillingAttributes errors={{}} t={mockT} attributes={{}} setValue={setValueMock} />,
    );

    await waitFor(() =>
      expect(mockedOpenmrsFetch).toHaveBeenCalledWith(
        '/module/addresshierarchy/ajax/getChildAddressHierarchyEntries.form?searchString=',
      ),
    );

    expect(screen.getByText('Company Name *')).toBeInTheDocument();
    expect(screen.getByText('Select Company')).toBeInTheDocument();

    // Open dropdown
    fireEvent.click(screen.getByText('Select Company'));

    // Select Ethio Telecom
    fireEvent.click(screen.getByText('Ethio Telecom'));

    expect(setValueMock).toHaveBeenCalledWith(
      'attributes',
      {
        [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompany]: '521ee5c6-b537-42c8-915e-1cf151919d63',
        creditCompanyId: 'CR-2026-014',
        creditCompanyName: 'Ethio Telecom',
      },
      { shouldDirty: true },
    );
  });

  it('preserves pre-populated Region, Zone, and Woreda in edit mode', () => {
    (useCreditCompanies as jest.Mock).mockReturnValue({ creditCompanies: [], isLoading: false });
    mockedOpenmrsFetch.mockReturnValue(new Promise(() => {}));

    renderWithFreshCache(
      <CreditCompanyBillingAttributes
        errors={{}}
        t={mockT}
        attributes={{
          [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyRegion]: 'Oromia',
          [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyZone]: 'Jimma',
          [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyWoreda]: 'Kersa',
        }}
        setValue={setValueMock}
      />,
    );

    expect((screen.getByLabelText('Region') as HTMLInputElement).value).toBe('Oromia');
    expect((screen.getByLabelText('Zone') as HTMLInputElement).value).toBe('Jimma');
    expect((screen.getByLabelText('Woreda') as HTMLInputElement).value).toBe('Kersa');
    expect(setValueMock).not.toHaveBeenCalled();
  });

  it('supports cascading Region -> Zone -> Woreda dropdown selection and resets child levels', async () => {
    (useCreditCompanies as jest.Mock).mockReturnValue({ creditCompanies: [], isLoading: false });
    mockedOpenmrsFetch.mockImplementation(async (url: string) => {
      if (url.endsWith('searchString=')) {
        return { data: [{ name: 'Oromia' }, { name: 'Amhara' }] };
      }
      if (url.endsWith('searchString=Oromia')) {
        return { data: [{ name: 'Jimma' }] };
      }
      if (url.endsWith(`searchString=${encodeURIComponent('Oromia|Jimma')}`)) {
        return { data: [{ name: 'Kersa' }] };
      }
      return { data: [] };
    });

    function Harness() {
      const [attributes, setAttributes] = useState<Record<string, any>>({});
      return (
        <CreditCompanyBillingAttributes
          errors={{}}
          t={mockT}
          attributes={attributes}
          setValue={(_, nextValue) => {
            setValueMock(nextValue);
            setAttributes(nextValue);
          }}
        />
      );
    }

    renderWithFreshCache(<Harness />);

    const regionInput = screen.getByLabelText('Region') as HTMLInputElement;
    const zoneInput = screen.getByLabelText('Zone') as HTMLInputElement;
    const woredaInput = screen.getByLabelText('Woreda') as HTMLInputElement;

    expect(zoneInput).toBeDisabled();
    expect(woredaInput).toBeDisabled();

    fireEvent.focus(regionInput);
    fireEvent.click(await screen.findByRole('option', { name: 'Oromia' }));
    await waitFor(() => expect(zoneInput).not.toBeDisabled());

    fireEvent.focus(zoneInput);
    fireEvent.click(await screen.findByRole('option', { name: 'Jimma' }));
    await waitFor(() => expect(woredaInput).not.toBeDisabled());

    fireEvent.focus(woredaInput);
    fireEvent.click(await screen.findByRole('option', { name: 'Kersa' }));

    expect(setValueMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        creditCompanyRegion: 'Oromia',
        creditCompanyZone: 'Jimma',
        creditCompanyWoreda: 'Kersa',
        [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyRegion]: 'Oromia',
        [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyZone]: 'Jimma',
        [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyWoreda]: 'Kersa',
      }),
    );

    fireEvent.change(regionInput, { target: { value: '' } });
    fireEvent.focus(regionInput);
    fireEvent.click(await screen.findByRole('option', { name: 'Amhara' }));

    await waitFor(() => expect(regionInput.value).toBe('Amhara'));
    expect(zoneInput.value).toBe('');
    expect(woredaInput.value).toBe('');
    expect(woredaInput).toBeDisabled();
  });
});
