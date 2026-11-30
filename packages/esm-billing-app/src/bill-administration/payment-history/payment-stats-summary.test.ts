import { MappedBill } from '../../types';
import { summarizeBills } from './payment-stats-summary.component';

describe('summarizeBills', () => {
  const bills = [
    {
      identifier: 'P1',
      payments: [{ amountTendered: 30 }, { amountTendered: 20 }],
      lineItems: [
        { price: 25, quantity: 2, paymentStatus: 'PAID' },
        { price: 10, quantity: 3, paymentStatus: 'EXEMPTED' },
      ],
    },
    {
      identifier: 'P1',
      payments: [{ amountTendered: 100 }],
      lineItems: [{ price: 100, quantity: 1, paymentStatus: 'PAID' }],
    },
    { identifier: 'P2', payments: [], lineItems: [{ price: 40, quantity: 1, paymentStatus: 'EXEMPTED' }] },
  ] as Array<MappedBill>;

  it('sums money and counts bills, patients, services and payments', () => {
    expect(summarizeBills(bills)).toEqual({
      collected: 150,
      payments: 3,
      exempted: 70,
      billsWithExemptions: 2,
      bills: 3,
      patients: 2,
      services: 4,
      averageBill: 75,
      largestBill: 100,
    });
  });

  it('returns zeros when there are no bills', () => {
    expect(summarizeBills([])).toMatchObject({ collected: 0, averageBill: 0, largestBill: 0, bills: 0 });
  });
});
