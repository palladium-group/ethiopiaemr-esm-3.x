import React from 'react';
import styles from '../payment-history.scss';
import { usePaymentFilterContext } from '../usePaymentFilterContext';
import { OpenmrsDateRangePicker } from '@openmrs/esm-framework';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';

export const DateRangeFilter = () => {
  const { t } = useTranslation();
  const { dateRange, setDateRange } = usePaymentFilterContext();

  const handleDateRangeChange = ([start, end]: Array<Date>) => {
    if (start && end) {
      setDateRange([dayjs(start).startOf('day').toDate(), dayjs(end).endOf('day').toDate()]);
    }
  };

  return (
    <OpenmrsDateRangePicker
      labelText={t('dateRange', 'Date range')}
      value={[...dateRange]}
      onChange={handleDateRangeChange}
      maxDate={new Date()}
      className={styles.dateRangePicker}
    />
  );
};
