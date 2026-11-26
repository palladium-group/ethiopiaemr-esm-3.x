import React, { useMemo } from 'react';
import { SkeletonText, Tile } from '@carbon/react';
import { useTranslation } from 'react-i18next';
import { MappedBill } from '../../types';
import { useCurrencyFormatting } from '../../helpers/currency';
import { isExemptedItem } from './filters/bill-filter';
import { itemTotal } from './bill-details-drawer.component';
import { usePaymentFilterContext } from './usePaymentFilterContext';
import { usePaymentTransactionHistory } from './usePaymentTransactionHistory';
import styles from './payment-history.scss';

const sum = (values: Array<number>) => values.reduce((acc, value) => acc + value, 0);

export const summarizeBills = (bills: Array<MappedBill>) => {
  const paidPerBill = bills.map((bill) => sum(bill.payments.map((payment) => payment.amountTendered))).filter(Boolean);
  const collected = sum(paidPerBill);
  return {
    collected,
    payments: sum(bills.map((bill) => bill.payments.length)),
    exempted: sum(bills.map((bill) => sum(bill.lineItems.filter(isExemptedItem).map(itemTotal)))),
    billsWithExemptions: bills.filter((bill) => bill.lineItems.some(isExemptedItem)).length,
    bills: bills.length,
    patients: new Set(bills.map((bill) => bill.identifier)).size,
    services: sum(bills.map((bill) => bill.lineItems.length)),
    // averages over bills that collected money, so fully exempted bills don't drag them to zero
    averageBill: paidPerBill.length ? collected / paidPerBill.length : 0,
    largestBill: paidPerBill.length ? Math.max(...paidPerBill) : 0,
  };
};

const StatTile = ({ label, value, detail }: { label: string; value: React.ReactNode; detail: string }) => (
  <Tile className={styles.statTile}>
    <p className={styles.secondaryText}>{label}</p>
    <p className={styles.statValue}>{value}</p>
    <p className={styles.secondaryText}>{detail}</p>
  </Tile>
);

/** Totals and counts for the bills matching the current filters. */
export const PaymentStatsSummary = () => {
  const { t } = useTranslation();
  const { format } = useCurrencyFormatting();
  const { filters } = usePaymentFilterContext();
  const { bills, isLoading } = usePaymentTransactionHistory(filters);
  const stats = useMemo(() => summarizeBills(bills), [bills]);

  if (isLoading) {
    return (
      <section className={styles.statsSummary} aria-busy="true">
        {Array.from({ length: 5 }, (_, index) => (
          <Tile key={index} className={styles.statTile}>
            <SkeletonText paragraph lineCount={3} />
          </Tile>
        ))}
      </section>
    );
  }

  // nothing to sum; the list below already says there are no transactions
  if (stats.bills === 0) {
    return null;
  }

  return (
    <section className={styles.statsSummary} aria-label={t('summary', 'Summary')}>
      <StatTile
        label={t('collected', 'Collected')}
        value={format(stats.collected)}
        detail={t('paymentsCount', '{{count}} payments', { count: stats.payments })}
      />
      <StatTile
        label={t('exempted', 'Exempted')}
        value={format(stats.exempted)}
        detail={t('billsWithExemptions', '{{count}} bills with exemptions', { count: stats.billsWithExemptions })}
      />
      <StatTile
        label={t('bills', 'Bills')}
        value={stats.bills}
        detail={t('patientsCount', '{{count}} patients', { count: stats.patients })}
      />
      <StatTile
        label={t('services', 'Services')}
        value={stats.services}
        detail={t('servicesPerBill', '{{value}} per bill', {
          value: stats.bills ? Number((stats.services / stats.bills).toFixed(1)) : 0,
        })}
      />
      <StatTile
        label={t('averageBill', 'Average bill')}
        value={format(stats.averageBill)}
        detail={t('largestBill', 'Largest {{amount}}', { amount: format(stats.largestBill) })}
      />
    </section>
  );
};
