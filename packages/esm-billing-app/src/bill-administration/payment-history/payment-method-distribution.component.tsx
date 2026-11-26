import React from 'react';
import {
  Table,
  TableHead,
  TableRow,
  TableHeader,
  TableBody,
  TableCell,
  DataTable,
  TableContainer,
  DataTableSkeleton,
} from '@carbon/react';
import { useTranslation } from 'react-i18next';
import { usePaymentModeGroupTotals } from './usePaymentModeGroupTotals';
import { usePaymentFilterContext } from './usePaymentFilterContext';
import EmptyPatientBill from '../../past-patient-bills/patient-bills-dashboard/empty-patient-bill.component';
import { useLayoutType } from '@openmrs/esm-framework';
import { usePaymentTransactionHistory } from './usePaymentTransactionHistory';
import { useCurrencyFormatting } from '../../helpers/currency';
import styles from './payment-history.scss';

type GroupTotal = { type: string; total: number };

const sum = (totals: Array<GroupTotal>) => totals.reduce((acc, { total }) => acc + total, 0);

const TotalsTable = ({
  title,
  groupHeader,
  totalLabel,
  totals,
}: {
  title: string;
  groupHeader: string;
  totalLabel: string;
  totals: Array<GroupTotal>;
}) => {
  const { t } = useTranslation();
  const { format: formatCurrency } = useCurrencyFormatting();
  const responsiveSize = useLayoutType() !== 'tablet' ? 'sm' : 'md';

  const headers = [
    { key: 'group', header: groupHeader },
    { key: 'total', header: t('total', 'Total') },
  ];
  const rows = [
    ...totals.map(({ type, total }) => ({ id: type, group: type, total: formatCurrency(total) })),
    { id: 'grand-total', group: <strong>{totalLabel}</strong>, total: <strong>{formatCurrency(sum(totals))}</strong> },
  ];

  return (
    <>
      <h5 className={styles.summaryTitle}>{title}</h5>
      <DataTable useZebraStyles size={responsiveSize} rows={rows} headers={headers}>
        {({ rows, headers, getHeaderProps, getRowProps, getTableProps, getTableContainerProps }) => (
          <TableContainer {...getTableContainerProps()}>
            <Table {...getTableProps()} aria-label={title} className={styles.totalsTable}>
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader
                      key={header.key}
                      className={header.key === 'total' ? styles.numeric : undefined}
                      {...getHeaderProps({ header })}>
                      {header.header}
                    </TableHeader>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id} {...getRowProps({ row })}>
                    {row.cells.map((cell) => (
                      <TableCell key={cell.id} className={cell.info.header === 'total' ? styles.numeric : undefined}>
                        {cell.value}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DataTable>
    </>
  );
};

const PaymentMethodDistribution = () => {
  const { t } = useTranslation();
  const { filters } = usePaymentFilterContext();
  const { bills: filteredBills, isLoading } = usePaymentTransactionHistory(filters);
  const { collected, exempted } = usePaymentModeGroupTotals(filteredBills);

  if (isLoading) {
    return (
      <DataTableSkeleton
        headers={[{ header: t('paymentMode', 'Payment Mode') }, { header: t('total', 'Total') }]}
        aria-label={t('paymentModeSummary', 'Payment Mode Summary')}
      />
    );
  }

  if (sum(collected) === 0 && sum(exempted) === 0) {
    return (
      <EmptyPatientBill
        title={t('noPaymentModes', 'No payment modes found')}
        subTitle={t('noPaymentModesSubtitle', 'No payment modes found for the selected filters')}
      />
    );
  }

  return (
    <>
      <TotalsTable
        title={t('collected', 'Collected')}
        groupHeader={t('paymentMode', 'Payment Mode')}
        totalLabel={t('totalCollected', 'Total Collected')}
        totals={collected}
      />
      {exempted.length > 0 && (
        <TotalsTable
          title={t('exempted', 'Exempted')}
          groupHeader={t('service', 'Service')}
          totalLabel={t('totalExempted', 'Total Exempted')}
          totals={exempted}
        />
      )}
    </>
  );
};

export default PaymentMethodDistribution;
