import { MappedBill } from '../../types';
import { isExemptedItem } from './filters/bill-filter';

const itemTotal = (item: MappedBill['lineItems'][number]) => item.price * item.quantity;

export type BreakdownGroup = 'paymentMode' | 'cashier' | 'serviceType' | 'exempted';

export interface BreakdownRow {
  /** Filter value for the group: payment mode name, cashier uuid or service type uuid. */
  key: string;
  label: string;
  bills: number;
  /** Payments for payment mode and cashier; services for service type and exempted. */
  count: number;
  amount: number;
}

type Entry = Omit<BreakdownRow, 'bills'>;

const entriesFor = (
  bill: MappedBill,
  group: BreakdownGroup,
  serviceTypeName: (uuid: string) => string,
): Array<Entry> => {
  switch (group) {
    case 'paymentMode':
      return bill.payments.map((payment) => ({
        key: payment.instanceType?.name,
        label: payment.instanceType?.name,
        count: 1,
        amount: payment.amountTendered,
      }));
    case 'cashier':
      return bill.cashier
        ? [
            {
              key: bill.cashier.uuid,
              label: bill.cashier.display,
              count: bill.payments.length,
              amount: bill.payments.reduce((sum, payment) => sum + payment.amountTendered, 0),
            },
          ]
        : [];
    case 'serviceType':
      // payments are recorded per bill, not per service, so paid services count at their billed price
      return bill.lineItems
        .filter((item) => !isExemptedItem(item))
        .map((item) => ({
          key: item.serviceTypeUuid,
          label: serviceTypeName(item.serviceTypeUuid),
          count: 1,
          amount: itemTotal(item),
        }));
    case 'exempted':
      return bill.lineItems.filter(isExemptedItem).map((item) => ({
        key: item.billableService,
        label: item.billableService,
        count: 1,
        amount: itemTotal(item),
      }));
  }
};

/** Totals of the bills grouped one way, largest amount first. */
export const breakDownBills = (
  bills: Array<MappedBill>,
  group: BreakdownGroup,
  serviceTypeName: (uuid: string) => string = (uuid) => uuid,
): Array<BreakdownRow> => {
  const rows = new Map<string, Entry & { billUuids: Set<string> }>();
  bills.forEach((bill) =>
    entriesFor(bill, group, serviceTypeName).forEach((entry) => {
      const row = rows.get(entry.key) ?? { ...entry, count: 0, amount: 0, billUuids: new Set<string>() };
      row.count += entry.count;
      row.amount += entry.amount;
      row.billUuids.add(bill.uuid);
      rows.set(entry.key, row);
    }),
  );
  return [...rows.values()]
    .map(({ billUuids, ...row }) => ({ ...row, bills: billUuids.size }))
    .sort((a, b) => b.amount - a.amount);
};
