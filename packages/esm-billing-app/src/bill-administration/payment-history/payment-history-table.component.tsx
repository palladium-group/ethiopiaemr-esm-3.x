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
  Tag,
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
import styles from './payment-history.scss';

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
        row.dateCreated,
        ...row.lineItems.map((item) => item.billableService),
        ...row.payments.map((payment) => payment.instanceType?.name),
        ...row.payments.flatMap((payment) => payment.attributes.map(({ value }) => value)),
      ].some((value) => `${value ?? ''}`.toLowerCase().includes(search)),
    );
  }, [debouncedSearchString, rows]);

  const { currentPage, goTo, results } = usePagination(searchResults, pageSize);
  const { pageSizes } = usePaginationInfo(pageSize, rows.length, currentPage, results.length);

  const transformedRows = results.map((row) => {
    return {
      ...row,
      // the report's bill query has no numeric id; duplicate ids made DataTable repeat one bill's cells
      id: row.uuid,
      billingService: row.lineItems.map((item, index) => (
        <span key={item.uuid}>
          {index > 0 && ', '}
          {item.billableService}
          {isExemptedItem(item) && (
            <Tag type="purple" size="sm" className={styles.exemptedTag}>
              {t('exempted', 'Exempted')}
            </Tag>
          )}
        </span>
      )),
      totalAmount: formatCurrency(row.payments.reduce((acc, payment) => acc + payment.amountTendered, 0)),
      referenceCodes: row.payments
        .map(({ attributes }) => attributes.map(({ value }) => value).join(', '))
        .filter((code) => code !== '')
        .join(', '),
    };
  });

  const handleExport = () => {
    const dataForExport = rows.map((row) => {
      return {
        ...row,
        totalAmount: formatCurrency(row.payments.reduce((acc, payment) => acc + payment.amountTendered, 0)),
      };
    });
    const data = dataForExport.map((row) => {
      return {
        'Receipt Number': row.receiptNumber,
        'Patient ID': row.identifier,
        'Patient Name': row.patientName,
        'Mode of Payment': row.payments
          .map((payment: (typeof row.payments)[0]) => payment.instanceType.name)
          .join(', '),
        'Total Amount Due': row.lineItems.reduce((acc, item) => acc + item.price, 0),
        'Date of Payment': row.payments.length ? dayjs(row.payments[0].dateCreated).format('DD-MM-YYYY') : '',
        'Total Amount Paid': row.payments.reduce((acc, payment) => acc + payment.amountTendered, 0),
        'Exempted Services': row.lineItems
          .filter(isExemptedItem)
          .map((item) => item.billableService)
          .join(', '),
        'Total Amount Exempted': row.lineItems
          .filter(isExemptedItem)
          .reduce((acc, item) => acc + item.price * item.quantity, 0),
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

        <Button size={responsiveSize} renderIcon={Download} iconDescription="Download" onClick={handleExport}>
          {t('download', 'Download')}
        </Button>
      </div>
      <DataTable useZebraStyles size="sm" rows={transformedRows} headers={headers}>
        {({ rows, headers, getHeaderProps, getRowProps, getTableProps, getTableContainerProps }) => (
          <TableContainer {...getTableContainerProps()}>
            <Table {...getTableProps()} size="sm" aria-label="sample table">
              <TableHead>
                <TableRow>
                  {headers.map((header) => (
                    <TableHeader
                      key={header.key}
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
                    })}>
                    {row.cells.map((cell) => (
                      <TableCell key={cell.id}>{cell.value}</TableCell>
                    ))}
                  </TableRow>
                ))}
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
    </div>
  );
};
