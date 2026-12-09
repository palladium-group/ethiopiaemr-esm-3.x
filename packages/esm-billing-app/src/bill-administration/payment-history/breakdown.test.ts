import { MappedBill } from '../../types';
import { breakDownBills } from './breakdown';

describe('breakDownBills', () => {
  const bills = [
    {
      uuid: 'b1',
      cashier: { uuid: 'c1', display: 'Abebe' },
      payments: [
        { instanceType: { name: 'Cash' }, amountTendered: 30, cashierName: 'Abebe' },
        { instanceType: { name: 'CBHI' }, amountTendered: 20, cashierName: 'Sara' },
      ],
      lineItems: [
        { billableService: 'CBC', serviceTypeUuid: 'lab', price: 25, quantity: 2, paymentStatus: 'PAID' },
        { billableService: 'Consultation', serviceTypeUuid: 'opd', price: 40, quantity: 1, paymentStatus: 'EXEMPTED' },
      ],
    },
    {
      uuid: 'b2',
      cashier: { uuid: 'c2', display: 'Sara' },
      payments: [{ instanceType: { name: 'Cash' }, amountTendered: 100, cashierName: 'Sara' }],
      lineItems: [{ billableService: 'X-ray', serviceTypeUuid: 'rad', price: 100, quantity: 1, paymentStatus: 'PAID' }],
    },
  ] as unknown as Array<MappedBill>;

  it('groups payments by payment mode, largest first', () => {
    expect(breakDownBills(bills, 'paymentMode')).toEqual([
      { key: 'Cash', label: 'Cash', bills: 2, count: 2, amount: 130 },
      { key: 'CBHI', label: 'CBHI', bills: 1, count: 1, amount: 20 },
    ]);
  });

  it('groups payments by who took them, not who created the bill', () => {
    expect(breakDownBills(bills, 'cashier')).toEqual([
      { key: 'Sara', label: 'Sara', bills: 2, count: 2, amount: 120 },
      { key: 'Abebe', label: 'Abebe', bills: 1, count: 1, amount: 30 },
    ]);
  });

  it('values paid services by service type at their billed price, leaving out exempted ones', () => {
    const names = { lab: 'Lab', rad: 'Radiology', opd: 'OPD' };
    expect(breakDownBills(bills, 'serviceType', (uuid) => names[uuid])).toEqual([
      { key: 'rad', label: 'Radiology', bills: 1, count: 1, amount: 100 },
      { key: 'lab', label: 'Lab', bills: 1, count: 1, amount: 50 },
    ]);
  });

  it('groups exempted services', () => {
    expect(breakDownBills(bills, 'exempted')).toEqual([
      { key: 'Consultation', label: 'Consultation', bills: 1, count: 1, amount: 40 },
    ]);
  });
});
