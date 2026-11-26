import React, { useMemo, useState } from 'react';
import {
  ContentSwitcher,
  DataTableSkeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import { useTranslation } from 'react-i18next';
import { useCurrencyFormatting } from '../../helpers/currency';
import EmptyPatientBill from '../../past-patient-bills/patient-bills-dashboard/empty-patient-bill.component';
import { Filter } from '../../types';
import { BreakdownGroup, breakDownBills } from './breakdown';
import { includesExemptions } from './filters/bill-filter';
import { useBillsServiceTypes } from './useBillServiceTypes';
import { usePaymentFilterContext } from './usePaymentFilterContext';
import { usePaymentTransactionHistory } from './usePaymentTransactionHistory';
import styles from './payment-history.scss';

/** Totals of the filtered bills, grouped by payment mode, cashier, service type or exempted service. */
export const PaymentBreakdown = ({ onShowBills }: { onShowBills: () => void }) => {
  const { t } = useTranslation();
  const { format } = useCurrencyFormatting();
  const { filters, applyFilters } = usePaymentFilterContext();
  const { bills, isLoading } = usePaymentTransactionHistory(filters);
  const { billsServiceTypes } = useBillsServiceTypes(bills);
  const [groupIndex, setGroupIndex] = useState(0);

  const groups: Array<{ id: BreakdownGroup; label: string; count: string; toFilter?: (key: string) => Filter }> = [
    {
      id: 'paymentMode',
      label: t('paymentMode', 'Payment Mode'),
      count: t('payments', 'Payments'),
      toFilter: (key) => ({ ...filters, paymentMethods: [key] }),
    },
    {
      id: 'cashier',
      label: t('cashier', 'Cashier'),
      count: t('payments', 'Payments'),
      toFilter: (key) => ({ ...filters, cashiers: [key] }),
    },
    {
      id: 'serviceType',
      label: t('serviceType', 'Service Type'),
      count: t('services', 'Services'),
      toFilter: (key) => ({ ...filters, serviceTypes: [key] }),
    },
    { id: 'exempted', label: t('exempted', 'Exempted'), count: t('services', 'Services') },
  ];
  const group = groups[groupIndex];

  const rows = useMemo(() => {
    if (group.id === 'exempted' && !includesExemptions(filters.paymentMethods)) {
      return [];
    }
    const serviceTypeName = (uuid: string) =>
      billsServiceTypes.find((type) => type.uuid === uuid)?.display ?? t('other', 'Other');
    return breakDownBills(bills, group.id, serviceTypeName);
  }, [bills, billsServiceTypes, filters.paymentMethods, group.id, t]);
  const total = rows.reduce((sum, row) => sum + row.amount, 0);

  const showBills = (key: string) => {
    applyFilters(group.toFilter(key));
    onShowBills();
  };

  if (isLoading) {
    return <DataTableSkeleton aria-label={t('breakdown', 'Breakdown')} />;
  }

  if (bills.length === 0) {
    return (
      <EmptyPatientBill
        title={t('noPaymentsInPeriod', 'No payments in this period')}
        subTitle={t('noPaymentsInPeriodSubtitle', 'Try a wider date range or fewer filters')}
      />
    );
  }

  return (
    <div className={styles.breakdown}>
      <div className={styles.breakdownToolbar}>
        <span className={styles.secondaryText}>{t('groupBy', 'Group by')}</span>
        <ContentSwitcher
          size="sm"
          selectedIndex={groupIndex}
          onChange={({ index }) => setGroupIndex(index)}
          className={styles.groupSwitcher}>
          {groups.map(({ id, label }) => (
            <Switch key={id} name={id} text={label} />
          ))}
        </ContentSwitcher>
      </div>
      {rows.length === 0 ? (
        <p className={styles.secondaryText}>{t('nothingExempted', 'Nothing was exempted in this period.')}</p>
      ) : (
        <Table size="sm" useZebraStyles aria-label={t('breakdownBy', 'Breakdown by {{group}}', { group: group.label })}>
          <TableHead>
            <TableRow>
              <TableHeader>{group.label}</TableHeader>
              <TableHeader className={styles.numeric}>{t('bills', 'Bills')}</TableHeader>
              <TableHeader className={styles.numeric}>{group.count}</TableHeader>
              <TableHeader className={styles.numeric}>{t('amount', 'Amount')}</TableHeader>
              <TableHeader className={styles.numeric}>{t('share', 'Share')}</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.key}
                {...(group.toFilter && {
                  className: styles.clickableRow,
                  tabIndex: 0,
                  title: t('showTheseBills', 'Show these bills'),
                  onClick: () => showBills(row.key),
                  onKeyDown: (event: React.KeyboardEvent) => event.key === 'Enter' && showBills(row.key),
                })}>
                <TableCell>{row.label}</TableCell>
                <TableCell className={styles.numeric}>{row.bills}</TableCell>
                <TableCell className={styles.numeric}>{row.count}</TableCell>
                <TableCell className={styles.numeric}>{format(row.amount)}</TableCell>
                <TableCell className={styles.numeric}>
                  <span className={styles.share}>
                    {Math.round((row.amount / (total || 1)) * 100)}%
                    <span className={styles.shareBar} aria-hidden>
                      <span style={{ width: `${(row.amount / (total || 1)) * 100}%` }} />
                    </span>
                  </span>
                </TableCell>
              </TableRow>
            ))}
            <TableRow className={styles.totalsRow}>
              <TableCell>{t('total', 'Total')}</TableCell>
              <TableCell />
              <TableCell className={styles.numeric}>{rows.reduce((sum, row) => sum + row.count, 0)}</TableCell>
              <TableCell className={styles.numeric}>{format(total)}</TableCell>
              <TableCell />
            </TableRow>
          </TableBody>
        </Table>
      )}
      {group.id === 'serviceType' && (
        <p className={styles.secondaryText}>
          {t('serviceTypeAmountNote', 'Paid services are counted at their billed price.')}
        </p>
      )}
    </div>
  );
};
