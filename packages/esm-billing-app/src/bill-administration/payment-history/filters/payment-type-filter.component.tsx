import { MultiSelect, SkeletonIcon } from '@carbon/react';
import React from 'react';
import { usePaymentModes } from '../../../billing.resource';
import styles from '../payment-history.scss';
import { useTranslation } from 'react-i18next';
import { usePaymentFilterContext } from '../usePaymentFilterContext';
import { EXEMPTED_FILTER } from './bill-filter';

interface PaymentTypeFilterProps {}

export const PaymentTypeFilter: React.FC<PaymentTypeFilterProps> = () => {
  const { t } = useTranslation();
  const { isLoading, paymentModes } = usePaymentModes(false);
  const { filters, setFilters } = usePaymentFilterContext();
  const handleSelectionChange = (selectedItems: Array<{ id: string; text: string }>) => {
    const selectedPaymentTypes = selectedItems.map((item) => item.text);
    setFilters({ ...filters, paymentMethods: selectedPaymentTypes });
  };

  if (isLoading) {
    return <SkeletonIcon className={styles.skeletonIcon} />;
  }

  const multiSelectItems = [
    ...paymentModes.map((method) => ({
      id: method.uuid,
      text: method.name,
    })),
    { id: EXEMPTED_FILTER, text: EXEMPTED_FILTER },
  ];

  return (
    <div style={{ width: '15rem' }}>
      <MultiSelect
        label={t('paymentType', 'Payment Type')}
        id="payment-type-filter"
        titleText={t('paymentType', 'Payment Type')}
        items={multiSelectItems}
        initialSelectedItems={multiSelectItems.filter((item) => filters.paymentMethods.includes(item.text))}
        itemToString={(item) => (item ? item.text : '')}
        selectionFeedback="top-after-reopen"
        onChange={(event) => handleSelectionChange(event.selectedItems)}
      />
    </div>
  );
};
