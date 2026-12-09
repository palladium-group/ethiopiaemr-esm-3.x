import React from 'react';
import { MultiSelect } from '@carbon/react';
import { useTranslation } from 'react-i18next';
import { usePaymentFilterContext } from '../usePaymentFilterContext';
import { usePaymentTransactionHistory } from '../usePaymentTransactionHistory';

interface MultiSelectItem {
  id: string;
  text: string;
}

export const CashierFilter: React.FC = () => {
  const { t } = useTranslation();
  const { filters, setFilters } = usePaymentFilterContext();
  // options come from every bill in the date range, so choosing one cashier doesn't hide the others
  const { allBills } = usePaymentTransactionHistory(filters);
  const uniqueCashiers = Array.from(
    new Map(allBills.filter((bill) => bill.cashier).map((bill) => [bill.cashier.uuid, bill.cashier])).values(),
  );

  const cashierSelectOptions: MultiSelectItem[] = uniqueCashiers.map((cashier) => ({
    id: cashier.uuid,
    text: cashier.display,
  }));

  const handleCashierSelection = (selectedItems: MultiSelectItem[]) => {
    const cashiers = selectedItems.map((item) => item.id);
    // a timesheet belongs to one cashier, so drop it once that cashier is no longer chosen
    const timesheet = cashiers.includes(filters.timesheet?.cashierUuid) ? filters.timesheet : undefined;
    setFilters({ ...filters, cashiers, timesheet });
  };

  const initialSelectedItems = cashierSelectOptions.filter((option) => filters.cashiers?.includes(option.id));

  return (
    <div style={{ width: '15rem' }}>
      <MultiSelect
        id="cashier-filter"
        label={t('cashier', 'Cashier')}
        titleText={t('cashier', 'Cashier')}
        items={cashierSelectOptions}
        // stays in place while empty so the filter row doesn't jump when bills load
        disabled={cashierSelectOptions.length === 0}
        initialSelectedItems={initialSelectedItems}
        itemToString={(item) => (item ? item.text : '')}
        selectionFeedback="top-after-reopen"
        onChange={(event) => handleCashierSelection(event.selectedItems)}
      />
    </div>
  );
};
