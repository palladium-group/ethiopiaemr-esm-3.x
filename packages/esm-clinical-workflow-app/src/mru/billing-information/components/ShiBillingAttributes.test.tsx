import React, { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { openmrsFetch } from '@openmrs/esm-framework';
import { ShiBillingAttributes } from './ShiBillingAttributes';
import { SHI_ATTRIBUTE_UUIDS } from '../billing-constants';

jest.mock('@openmrs/esm-framework', () => ({
  openmrsFetch: jest.fn(),
  OpenmrsDatePicker: ({ id, labelText, value, onChange }: any) => (
    <div>
      <label htmlFor={id}>{labelText}</label>
      <input id={id} data-testid="mock-date-picker" value={value || ''} onChange={(e) => onChange(e.target.value)} />
    </div>
  ),
}));

const mockedOpenmrsFetch = openmrsFetch as jest.Mock;

describe('ShiBillingAttributes', () => {
  const t = (key: string, defaultMessage?: string) => defaultMessage || key;
  const setValueMock = jest.fn();

  const renderWithFreshCache = (ui: React.ReactElement) =>
    render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{ui}</SWRConfig>);

  beforeEach(() => {
    jest.clearAllMocks();
    mockedOpenmrsFetch.mockResolvedValue({ data: [] });
  });

  it('preserves pre-populated Region, Zone, and Woreda in edit mode while hierarchy entries load', () => {
    mockedOpenmrsFetch.mockReturnValue(new Promise(() => {}));

    renderWithFreshCache(
      <ShiBillingAttributes
        errors={{}}
        t={t as any}
        attributes={{
          [SHI_ATTRIBUTE_UUIDS.shiId]: 'SHI-1234',
          [SHI_ATTRIBUTE_UUIDS.shiExpiryDate]: '2027-06-30',
          [SHI_ATTRIBUTE_UUIDS.shiRegion]: 'Oromia',
          [SHI_ATTRIBUTE_UUIDS.shiZone]: 'Jimma',
          [SHI_ATTRIBUTE_UUIDS.shiWoreda]: 'Kersa',
        }}
        setValue={setValueMock}
      />,
    );

    expect((screen.getByLabelText(/SHI ID/) as HTMLInputElement).value).toBe('SHI-1234');
    expect((screen.getByLabelText(/SHI Expiry Date/) as HTMLInputElement).value).toBe('2027-06-30');
    expect((screen.getByLabelText(/SHI Region/) as HTMLInputElement).value).toBe('Oromia');
    expect((screen.getByLabelText(/SHI Zone/) as HTMLInputElement).value).toBe('Jimma');
    expect((screen.getByLabelText(/SHI Woreda/) as HTMLInputElement).value).toBe('Kersa');
    expect(setValueMock).not.toHaveBeenCalled();
  });

  it('supports cascading Region -> Zone -> Woreda dropdown selection and resets child levels', async () => {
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
        <ShiBillingAttributes
          errors={{}}
          t={t as any}
          attributes={attributes}
          setValue={(_, nextValue) => {
            setValueMock(nextValue);
            setAttributes(nextValue);
          }}
        />
      );
    }

    renderWithFreshCache(<Harness />);

    const regionInput = screen.getByLabelText(/SHI Region/) as HTMLInputElement;
    const zoneInput = screen.getByLabelText(/SHI Zone/) as HTMLInputElement;
    const woredaInput = screen.getByLabelText(/SHI Woreda/) as HTMLInputElement;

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
        shiRegion: 'Oromia',
        shiZone: 'Jimma',
        shiWoreda: 'Kersa',
        [SHI_ATTRIBUTE_UUIDS.shiRegion]: 'Oromia',
        [SHI_ATTRIBUTE_UUIDS.shiZone]: 'Jimma',
        [SHI_ATTRIBUTE_UUIDS.shiWoreda]: 'Kersa',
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
