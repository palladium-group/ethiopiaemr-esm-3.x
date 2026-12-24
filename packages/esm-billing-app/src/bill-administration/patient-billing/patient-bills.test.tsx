import React from 'react';
import { render, screen } from '@testing-library/react';
import { mapBillProperties } from '../../billing.resource';
import { configSchema } from '../../config-schema';
import { PatientInvoice } from '../../types';
import PatientBills from './patient-bills.component';

jest.mock('../../helpers/currency', () => ({
  useCurrencyFormatting: () => ({ format: (amount: number) => `ETB ${Number(amount).toFixed(2)}` }),
}));
jest.mock('./bill-line-items.component', () => () => null);

// The shape patientBillsUrl returns: the payments total, without the payments themselves.
const bill = (uuid: string, price: number, totalPayments: number) =>
  mapBillProperties({
    uuid,
    patient: { uuid: 'patient', display: 'MRN - Test Patient' },
    lineItems: [{ uuid: `${uuid}-item`, price, quantity: 1, billableService: 's1:Card Fee' }],
    totalPayments,
  } as unknown as PatientInvoice);

describe('PatientBills', () => {
  it('requests the payments total the table shows', () => {
    expect(configSchema.patientBillsUrl._default).toContain('totalPayments');
  });

  it.each([
    [100, 'PAID', 'ETB 100.00'],
    [40, 'POSTED', 'ETB 40.00'],
    [0, 'PENDING', 'ETB 0.00'],
  ])('shows what was paid and the matching status when %s of 100 is paid', (paid, status, amountPaid) => {
    render(<PatientBills bills={[bill('b1', 100, paid)]} />);

    expect(screen.getByText(status)).toBeInTheDocument();
    expect(screen.getAllByText(amountPaid).length).toBeGreaterThan(0);
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });
});
