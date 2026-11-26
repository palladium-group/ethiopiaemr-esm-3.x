import { useMemo } from 'react';
import { MappedBill } from '../../types';
import { includesExemptions, isExemptedItem } from './filters/bill-filter';
import { usePaymentFilterContext } from './usePaymentFilterContext';

type GroupTotal = { type: string; total: number };

const toGroupTotals = (totals: Record<string, number>): Array<GroupTotal> =>
  Object.entries(totals)
    .map(([type, total]) => ({ type, total }))
    .sort((a, b) => b.total - a.total);

/** Money collected per payment mode, and the value exempted per service, for the filtered bills. */
export const usePaymentModeGroupTotals = (bills: MappedBill[] = []) => {
  const { filters } = usePaymentFilterContext();
  const showExemptions = includesExemptions(filters.paymentMethods);

  return useMemo(() => {
    const collected: Record<string, number> = {};
    const exempted: Record<string, number> = {};

    bills.forEach((bill) => {
      bill.payments.forEach((payment) => {
        const mode = payment.instanceType.name;
        collected[mode] = (collected[mode] ?? 0) + payment.amountTendered;
      });
      if (showExemptions) {
        bill.lineItems.filter(isExemptedItem).forEach((item) => {
          exempted[item.billableService] = (exempted[item.billableService] ?? 0) + item.price * item.quantity;
        });
      }
    });

    return { collected: toGroupTotals(collected), exempted: toGroupTotals(exempted) };
  }, [bills, showExemptions]);
};
