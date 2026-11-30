import React from 'react';
import { Button } from '@carbon/react';
import { useTranslation } from 'react-i18next';
import { Filter } from './filter.component';
import { TimesheetsFilter } from './timesheets-filter.component';
import { DateRangeFilter } from './date-ranger-filter.component';
import { usePaymentFilterContext } from '../usePaymentFilterContext';
import styles from './filter-dashboard.scss';

export const FilterDashboard = () => {
  const { t } = useTranslation();
  const { filters, resetFilters, resetKey } = usePaymentFilterContext();
  const hasFilters = !!filters.paymentMethods?.length || !!filters.serviceTypes?.length || !!filters.cashiers?.length;

  return (
    <div className={styles.filterDashboard}>
      {/* the multiselects only read their selection on mount, so remount them on reset */}
      <div className={styles.filterContainer} key={resetKey}>
        <DateRangeFilter />
        <Filter />
        <TimesheetsFilter />
        {hasFilters && (
          <Button kind="ghost" size="md" onClick={resetFilters}>
            {t('clearFilters', 'Clear filters')}
          </Button>
        )}
      </div>
    </div>
  );
};
