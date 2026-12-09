import React, { useMemo, useState } from 'react';
import {
  DataTable,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Pagination,
  Search,
  TableContainer,
  Button,
  DataTableHeader,
} from '@carbon/react';
import { Download } from '@carbon/react/icons';
import { useTranslation } from 'react-i18next';
import { useDebounce, useLayoutType, usePagination } from '@openmrs/esm-framework';
import { usePaginationInfo } from '@openmrs/esm-patient-common-lib';
import { DataTableRow, MappedBill } from '../../types';
import { exportToExcel } from '../../helpers/excelExport';
import dayjs from 'dayjs';
import { useCurrencyFormatting } from '../../helpers/currency';
import { isExemptedItem } from './filters/bill-filter';
import { BillDetailsDrawer, formatBillDate, itemTotal } from './bill-details-drawer.component';
import styles from './payment-history.scss';

const NUMERIC_COLUMNS = ['serviceCount', 'paymentCount', 'billedAmount', 'totalAmount', 'exemptedAmount'];

export const PaymentHistoryTable = ({
  headers,
  rows = [],
}: {
  headers: Array<DataTableHeader>;
  rows: Array<MappedBill>;
}) => {
  const { t } = useTranslation();
  const { format: formatCurrency } = useCurrencyFormatting();

  const [pageSize, setPageSize] = useState(10);
  const responsiveSize = useLayoutType() !== 'tablet' ? 'sm' : 'md';
  const [searchString, setSearchString] = useState('');
  const [openBillUuid, setOpenBillUuid] = useState<string | null>(null);
  const debouncedSearchString = useDebounce(searchString, 300);

  const searchResults = useMemo(() => {
    const search = debouncedSearchString?.trim().toLowerCase();
    if (!search) {
      return rows;
    }
    // match what the cashier sees: the nested line items and payments used to stringify as [object Object]
    return rows.filter((row) =>
      [
        row.receiptNumber,
        row.patientName,
        row.identifier,
        formatBillDate(row),
        ...row.lineItems.map((item) => item.billableService),
        ...row.payments.map((payment) => payment.instanceType?.name),
        ...row.payments.flatMap((payment) => payment.attributes.map(({ value }) => value)),
      ].some((value) => `${value ?? ''}`.toLowerCase().includes(search)),
    );
  }, [debouncedSearchString, rows]);

  const { currentPage, goTo, results } = usePagination(searchResults, pageSize);
  const { pageSizes } = usePaginationInfo(pageSize, rows.length, currentPage, results.length);

  const paid = (row: MappedBill) => row.payments.reduce((acc, payment) => acc + payment.amountTendered, 0);
  const billed = (row: MappedBill) => row.lineItems.reduce((acc, item) => acc + itemTotal(item), 0);
  const exempted = (row: MappedBill) =>
    row.lineItems.filter(isExemptedItem).reduce((acc, item) => acc + itemTotal(item), 0);
  // totals of every bill matching the filters and search, not just this page
  const totals = {
    billedAmount: formatCurrency(searchResults.reduce((acc, row) => acc + billed(row), 0)),
    totalAmount: formatCurrency(searchResults.reduce((acc, row) => acc + paid(row), 0)),
    exemptedAmount: formatCurrency(searchResults.reduce((acc, row) => acc + exempted(row), 0)),
    serviceCount: searchResults.reduce((acc, row) => acc + row.lineItems.length, 0),
    paymentCount: searchResults.reduce((acc, row) => acc + row.payments.length, 0),
  };

  const transformedRows = results.map((row) => {
    return {
      // the report's bill query has no numeric id; duplicate ids made DataTable repeat one bill's cells
      id: row.uuid,
      dateCreated: formatBillDate(row),
      receiptNumber: row.receiptNumber,
      patientName: (
        <>
          <div>{row.patientName}</div>
          <div className={styles.secondaryText}>{row.identifier}</div>
        </>
      ),
      serviceCount: row.lineItems.length,
      paymentCount: row.payments.length,
      billedAmount: formatCurrency(billed(row)),
      totalAmount: formatCurrency(paid(row)),
      exemptedAmount: row.lineItems.some(isExemptedItem) ? formatCurrency(exempted(row)) : '--',
    };
  });
  const openBill = rows.find((row) => row.uuid === openBillUuid);

  const handleExport = () => {
    const data = rows.map((row) => {
      return {
        'Receipt Number': row.receiptNumber,
        'Patient ID': row.identifier,
        'Patient Name': row.patientName,
        'Mode of Payment': row.payments
          .map((payment: (typeof row.payments)[0]) => payment.instanceType.name)
          .join(', '),
        'Total Amount Due': row.lineItems.reduce((acc, item) => acc + itemTotal(item), 0),
        'Date of Payment': row.payments.length ? dayjs(row.payments[0].dateCreated).format('DD-MM-YYYY') : '',
        'Total Amount Paid': paid(row),
        'Exempted Services': row.lineItems
          .filter(isExemptedItem)
          .map((item) => item.billableService)
          .join(', '),
        'Total Amount Exempted': row.lineItems.filter(isExemptedItem).reduce((acc, item) => acc + itemTotal(item), 0),
        'Reason/Reference': row.payments
          .map(({ attributes }) => attributes.map(({ value }) => value).join(' '))
          .filter((code) => code !== '')
          .join(', '),
      };
    });

    exportToExcel(data, {
      fileName: `Transaction History - ${dayjs().format('DDD-MMM-YYYY:HH-mm-ss')}`,
      sheetName: t('paymentHistory', 'Payment History'),
    });
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', width: '100%' }}>
        <Search
          size="sm"
          placeholder={t('searchTransactions', 'Search transactions table')}
          labelText={t('searchTransactions', 'Search transactions table')}
          closeButtonLabelText={t('clearSearch', 'Clear search input')}
          id="search-transactions"
          onChange={(event) => {
            setSearchString(event.target.value);
            goTo(1);
          }}
        />

        <Button
          size={responsiveSize}
          renderIcon={Download}
          iconDescription={t('download', 'Download')}
          onClick={handleExport}>
          {t('download', 'Download')}
        </Button>
      </div>
      <DataTable useZebraStyles size="sm" rows={transformedRows} headers={headers}>
        {({ rows, headers, getHeaderProps, getRowProps, getTableProps, getTableContainerProps }) => (
          <TableContainer {...getTableContainerProps()}>
            <Table {...getTableProps()} size="sm" aria-label={t('transactionHistory', 'Transaction History')}>
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader
                      key={header.key}
                      className={NUMERIC_COLUMNS.includes(header.key) ? styles.numeric : undefined}
                      {...getHeaderProps({
                        header,
                      })}>
                      {header.header}
                    </TableHeader>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    {...getRowProps({
                      row,
                    })}
                    className={styles.clickableRow}
                    tabIndex={0}
                    onClick={() => setOpenBillUuid(row.id)}
                    onKeyDown={(event: React.KeyboardEvent) => event.key === 'Enter' && setOpenBillUuid(row.id)}>
                    {row.cells.map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={NUMERIC_COLUMNS.includes(cell.info.header) ? styles.numeric : styles.noWrap}>
                        {cell.value}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                <TableRow className={styles.totalsRow}>
                  {headers.map((header, index) => (
                    <TableCell
                      key={header.key}
                      className={NUMERIC_COLUMNS.includes(header.key) ? styles.numeric : styles.noWrap}>
                      {index === 0
                        ? t('totalBills', 'Total ({{count}} bills)', { count: searchResults.length })
                        : totals[header.key] ?? ''}
                    </TableCell>
                  ))}
                </TableRow>
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </DataTable>
      {pageSizes.length > 1 && (
        <Pagination
          forwardText={t('nextPage', 'Next page')}
          backwardText={t('previousPage', 'Previous page')}
          page={currentPage ?? 1}
          pageSize={pageSize ?? 10}
          pageSizes={pageSizes}
          totalItems={searchResults.length ?? 0}
          size={responsiveSize}
          onChange={({ page: newPage, pageSize }) => {
            if (newPage !== currentPage) {
              goTo(newPage);
            }
            setPageSize(pageSize);
          }}
        />
      )}
      {openBill && <BillDetailsDrawer bill={openBill} onClose={() => setOpenBillUuid(null)} />}
    </div>
  );
};
