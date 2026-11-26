import { MappedBill } from '../../types';
import { breakDownBills } from './breakdown';

describe('breakDownBills', () => {
  const bills = [
    {
      uuid: 'b1',
      cashier: { uuid: 'c1', display: 'Abebe' },
      payments: [
        { instanceType: { name: 'Cash' }, amountTendered: 30 },
        { instanceType: { name: 'CBHI' }, amountTendered: 20 },
      ],
      lineItems: [
        { billableService: 'CBC', serviceTypeUuid: 'lab', price: 25, quantity: 2, paymentStatus: 'PAID' },
        { billableService: 'Consultation', serviceTypeUuid: 'opd', price: 40, quantity: 1, paymentStatus: 'EXEMPTED' },
      ],
    },
    {
      uuid: 'b2',
      cashier: { uuid: 'c2', display: 'Sara' },
      payments: [{ instanceType: { name: 'Cash' }, amountTendered: 100 }],
      lineItems: [{ billableService: 'X-ray', serviceTypeUuid: 'rad', price: 100, quantity: 1, paymentStatus: 'PAID' }],
    },
  ] as unknown as Array<MappedBill>;

  it('groups payments by payment mode, largest first', () => {
    expect(breakDownBills(bills, 'paymentMode')).toEqual([
      { key: 'Cash', label: 'Cash', bills: 2, count: 2, amount: 130 },
      { key: 'CBHI', label: 'CBHI', bills: 1, count: 1, amount: 20 },
    ]);
  });

  it('groups bills by cashier', () => {
    expect(breakDownBills(bills, 'cashier')).toEqual([
      { key: 'c2', label: 'Sara', bills: 1, count: 1, amount: 100 },
      { key: 'c1', label: 'Abebe', bills: 1, count: 2, amount: 50 },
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
