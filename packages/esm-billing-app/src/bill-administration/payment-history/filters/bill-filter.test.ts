import { EXEMPTED_FILTER, filterBills, isCashierTimesheet } from './bill-filter';
import { Filter, MappedBill } from '../../../types';

describe('Bill Filter', () => {
  const mockBills: Array<MappedBill> = [
    {
      uuid: '1',
      payments: [
        { instanceType: { name: 'Cash' }, amount: 100, cashierName: 'Abebe' },
        { instanceType: { name: 'MPESA' }, amount: 200, cashierName: 'Sara' },
      ],
      lineItems: [{ serviceTypeUuid: 'service-1' }, { serviceTypeUuid: 'service-2' }],
      status: 'PAID',
      cashier: { uuid: 'cashier-1' },
    },
    {
      uuid: '2',
      payments: [{ instanceType: { name: 'Cash' }, amount: 300, cashierName: 'Sara' }],
      lineItems: [{ serviceTypeUuid: 'service-3' }],
      status: 'PENDING',
      cashier: { uuid: 'cashier-2' },
    },
  ] as Array<MappedBill>;

  it('should return all bills when no filters are applied', () => {
    const filters: Filter = {};
    const result = filterBills(mockBills, filters);
    expect(result).toHaveLength(2);
    expect(result).toEqual(mockBills);
  });

  it('should filter bills by payment method', () => {
    const filters: Filter = {
      paymentMethods: ['MPESA'],
    };
    const result = filterBills(mockBills, filters);
    expect(result).toHaveLength(1);
    expect(result[0].payments).toHaveLength(1);
    expect(result[0].payments[0].instanceType.name).toBe('MPESA');
  });

  it('should filter bills by multiple payment methods', () => {
    const filters: Filter = {
      paymentMethods: ['Cash', 'MPESA'],
    };
    const result = filterBills(mockBills, filters);
    expect(result).toHaveLength(2);
  });

  it('should filter bills by service type', () => {
    const filters: Filter = {
      serviceTypes: ['service-1'],
    };
    const result = filterBills(mockBills, filters);
    expect(result).toHaveLength(1);
    expect(result[0].uuid).toBe('1');
  });

  it('filters by who took the payment, not who created the bill', () => {
    const result = filterBills(mockBills, { cashiers: ['Sara'] });
    expect(result.map((bill) => bill.uuid)).toEqual(['1', '2']);
    expect(result[0].payments.map((payment) => payment.instanceType.name)).toEqual(['MPESA']);
  });

  it('drops bills with no payments taken by the chosen cashiers', () => {
    expect(filterBills(mockBills, { cashiers: ['Abebe'] }).map((bill) => bill.uuid)).toEqual(['1']);
  });

  it('should filter bills by status', () => {
    const filters: Filter = {
      status: 'PENDING',
    };
    const result = filterBills(mockBills, filters);
    expect(result).toHaveLength(1);
    expect(result[0].status).toBe('PENDING');
  });

  it('should combine multiple filters', () => {
    const filters: Filter = {
      paymentMethods: ['Cash'],
      serviceTypes: ['service-1'],
      cashiers: ['Abebe'],
      status: 'PAID',
    };
    const result = filterBills(mockBills, filters);
    expect(result).toHaveLength(1);
    expect(result[0].uuid).toBe('1');
  });

  it('should return empty array when no bills match filters', () => {
    const filters: Filter = {
      paymentMethods: ['NonExistentMethod'],
    };
    const result = filterBills(mockBills, filters);
    expect(result).toHaveLength(0);
  });

  it('should handle case-insensitive payment method matching', () => {
    const filters: Filter = {
      paymentMethods: ['cash', 'mpesa'], // lowercase
    };
    const result = filterBills(mockBills, filters);
    expect(result).toHaveLength(2);
  });

  it('should filter out bills with no payments when payment methods are specified', () => {
    const billsWithEmptyPayments = [
      ...mockBills,
      {
        uuid: '3',
        payments: [],
        lineItems: [],
        status: 'PENDING',
        cashier: { uuid: 'cashier-3' },
      } as MappedBill,
    ];

    const filters: Filter = {
      paymentMethods: ['Cash'],
    };
    const result = filterBills(billsWithEmptyPayments, filters);
    expect(result).toHaveLength(2);
    expect(result.find((bill) => bill.uuid === '3')).toBeUndefined();
  });

  describe('exemptions', () => {
    const partlyExempted = {
      uuid: 'partly-exempted',
      payments: [{ instanceType: { name: 'Cash' }, amountTendered: 40 }],
      lineItems: [
        { billableService: 'Consultation', paymentStatus: 'PAID' },
        { billableService: 'CBC', paymentStatus: 'EXEMPTED' },
      ],
      status: 'PAID',
      cashier: { uuid: 'cashier-1' },
    } as MappedBill;
    const fullyExempted = {
      uuid: 'fully-exempted',
      payments: [],
      lineItems: [{ billableService: 'CBC', paymentStatus: 'EXEMPTED' }],
      status: 'EXEMPTED',
      cashier: null,
    } as MappedBill;
    const bills = [partlyExempted, fullyExempted];

    it('keeps a fully exempted bill even though nothing was paid on it', () => {
      expect(filterBills(bills, {}).map((bill) => bill.uuid)).toEqual(['partly-exempted', 'fully-exempted']);
    });

    it('shows only bills with exempted items, and none of their payments, when only Exempted is chosen', () => {
      const result = filterBills(bills, { paymentMethods: [EXEMPTED_FILTER] });
      expect(result.map((bill) => bill.uuid)).toEqual(['partly-exempted', 'fully-exempted']);
      expect(result[0].payments).toHaveLength(0);
    });

    it('drops bills that were only exempted once a cashier is chosen, since no one took a payment', () => {
      expect(filterBills(bills, { cashiers: ['Abebe'] })).toHaveLength(0);
    });

    it('drops bills that were only exempted when Exempted is not among the chosen payment types', () => {
      const result = filterBills(bills, { paymentMethods: ['Cash'] });
      expect(result.map((bill) => bill.uuid)).toEqual(['partly-exempted']);
    });
  });

  describe('timesheet', () => {
    const shift = {
      uuid: 'shift',
      cashierName: 'Abebe',
      clockIn: '2026-11-25T08:00:00',
      clockOut: '2026-11-25T16:00:00',
    };
    const bill = {
      uuid: 'bill',
      payments: [
        { cashierName: 'Abebe', amountTendered: 40, dateCreated: new Date('2026-11-25T09:00:00').getTime() },
        { cashierName: 'Abebe', amountTendered: 60, dateCreated: new Date('2026-11-25T18:00:00').getTime() },
        { cashierName: 'Sara', amountTendered: 80, dateCreated: new Date('2026-11-25T10:00:00').getTime() },
      ],
      lineItems: [],
      status: 'PAID',
      cashier: { uuid: 'cashier-1' },
    } as unknown as MappedBill;

    it('keeps only the payments taken during the shift', () => {
      const result = filterBills([bill], { timesheet: shift });
      expect(result[0].payments.map((payment) => payment.amountTendered)).toEqual([40]);
    });

    it('drops payments another cashier took during the shift', () => {
      const result = filterBills([bill], { timesheet: { ...shift, cashierName: 'Sara', clockOut: null } });
      expect(result[0].payments.map((payment) => payment.amountTendered)).toEqual([80]);
    });

    it('treats a shift that is still open as running until now', () => {
      const result = filterBills([bill], { timesheet: { ...shift, clockOut: null } });
      expect(result[0].payments.map((payment) => payment.amountTendered)).toEqual([40, 60]);
    });
  });

  it('matches a timesheet to the payment taker by person name, since timesheets and payments share no id', () => {
    expect(isCashierTimesheet('5-9 - Abebe Kebede', 'Abebe Kebede')).toBe(true);
    expect(isCashierTimesheet('Abebe Kebede', 'Abebe Kebede (abebe)')).toBe(true);
    expect(isCashierTimesheet('5-9 - Abebe', 'Abebech Tola')).toBe(false);
  });
});
