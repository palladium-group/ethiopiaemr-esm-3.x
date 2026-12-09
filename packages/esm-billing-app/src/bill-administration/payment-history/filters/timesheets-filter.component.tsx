import { Select, SelectItem } from '@carbon/react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import styles from '../payment-history.scss';
import { usePaymentFilterContext } from '../usePaymentFilterContext';
import { useTimeSheets } from '../../payment-points/payment-points.resource';
import { isCashierTimesheet } from './bill-filter';

/** Narrows the report to one shift of a chosen cashier; only shown once a cashier is selected. */
export const TimesheetsFilter = () => {
  const { t } = useTranslation();
  const { filters, setFilters } = usePaymentFilterContext();
  const { timesheets } = useTimeSheets();
  const cashiers = filters.cashiers ?? [];

  const cashierOf = (sheet) => cashiers.find((name) => isCashierTimesheet(sheet.cashier.display, name));
  const selectedCashiersTimesheets = [...(timesheets ?? [])]
    .filter(cashierOf)
    .sort((a, b) => new Date(b.clockIn).getTime() - new Date(a.clockIn).getTime());

  if (selectedCashiersTimesheets.length === 0) {
    return null;
  }

  const handleChange = (uuid: string) => {
    const sheet = selectedCashiersTimesheets.find((s) => s.uuid === uuid);
    setFilters({
      ...filters,
      timesheet: sheet
        ? { uuid: sheet.uuid, cashierName: cashierOf(sheet), clockIn: sheet.clockIn, clockOut: sheet.clockOut }
        : undefined,
    });
  };

  return (
    <Select
      id="timesheet"
      labelText={t('timesheet', 'Timesheet')}
      className={styles.timesheetsFilter}
      value={filters.timesheet?.uuid ?? ''}
      onChange={(event) => handleChange(event.target.value)}>
      <SelectItem value="" text={t('allShifts', 'All shifts')} />
      {selectedCashiersTimesheets.map((sheet) => (
        <SelectItem
          key={sheet.uuid}
          value={sheet.uuid}
          text={cashiers.length > 1 ? `${sheet.display} (${sheet.cashier.display})` : sheet.display}
        />
      ))}
    </Select>
  );
};
