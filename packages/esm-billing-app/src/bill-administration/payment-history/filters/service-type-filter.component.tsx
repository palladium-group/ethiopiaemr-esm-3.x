import { MultiSelect } from '@carbon/react';
import React from 'react';
import { useBillsServiceTypes } from '../useBillServiceTypes';
import { useTranslation } from 'react-i18next';
import { usePaymentFilterContext } from '../usePaymentFilterContext';
import { usePaymentTransactionHistory } from '../usePaymentTransactionHistory';

export const ServiceTypeFilter = () => {
  const { t } = useTranslation();
  const { filters, setFilters } = usePaymentFilterContext();
  // options come from every bill in the date range, so choosing one doesn't hide the others
  const { allBills } = usePaymentTransactionHistory(filters);
  const { billsServiceTypes, isLoading } = useBillsServiceTypes(allBills);

  const serviceTypeSelectOptions = billsServiceTypes.map((type) => ({
    id: type.uuid,
    text: type.display,
  }));
  const initialSelectedItems = serviceTypeSelectOptions.filter((option) => filters.serviceTypes.includes(option.id));

  const handleServiceTypeSelection = (selectedItems: Array<{ id: string; text: string }>) => {
    const selectedServiceTypes = selectedItems.map((item) => item.id);
    setFilters({ ...filters, serviceTypes: selectedServiceTypes });
  };

  return (
    <div style={{ width: '15rem' }}>
      <MultiSelect
        id="service-type-filter"
        label={t('serviceType', 'Service Type')}
        titleText={t('serviceType', 'Service Type')}
        items={serviceTypeSelectOptions}
        // stays in place while empty so the filter row doesn't jump when bills load
        disabled={isLoading || serviceTypeSelectOptions.length === 0}
        initialSelectedItems={initialSelectedItems}
        itemToString={(item) => (item ? item.text : '')}
        selectionFeedback="top-after-reopen"
        onChange={(event) => handleServiceTypeSelection(event.selectedItems)}
      />
    </div>
  );
};
