import dayjs from 'dayjs';
import { useBills } from '../../billing.resource';
import { Filter, MappedBill, PaymentStatus } from '../../types';
import { filterBills } from './filters/bill-filter';
import { usePaymentFilterContext } from './usePaymentFilterContext';

function extractServiceName(billableService: string): string {
  const parts = billableService.split(':');
  if (parts.length === 1) {
    return billableService.trim();
  }
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return parts[0].trim().match(uuidPattern) ? parts[1].trim() : parts[0].trim();
}

export const usePaymentTransactionHistory = (filters: Filter) => {
  const { dateRange } = usePaymentFilterContext();
  const from = dayjs(dateRange[0]).toDate();
  const to = dayjs(dateRange[1]).toDate();
  const paid = useBills('', PaymentStatus.PAID, from, to);
  // a bill whose every item is exempted gets status EXEMPTED and would otherwise never show up
  const exempted = useBills('', PaymentStatus.EXEMPTED, from, to);

  const bills = [...(paid.bills ?? []), ...(exempted.bills ?? [])].sort(
    (a, b) => dayjs(b.dateCreatedUnformatted).valueOf() - dayjs(a.dateCreatedUnformatted).valueOf(),
  );

  const withServiceNames = (bill: MappedBill): MappedBill => ({
    ...bill,
    lineItems: bill.lineItems.map((item) => ({
      ...item,
      billableService: extractServiceName(item.billableService),
    })),
  });
  const filteredBills = filterBills(bills, filters).map(withServiceNames);

  return {
    bills: filteredBills,
    /** Every bill in the date range, before the other filters; filter options come from these. */
    allBills: bills,
    isLoading: paid.isLoading || exempted.isLoading,
    isValidating: paid.isValidating || exempted.isValidating,
    error: paid.error ?? exempted.error,
  };
};
