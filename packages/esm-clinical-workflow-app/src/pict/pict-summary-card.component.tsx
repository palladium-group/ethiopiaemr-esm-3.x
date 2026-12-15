import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  DataTable,
  DataTableSkeleton,
  InlineLoading,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import { CardHeader, EmptyState, ErrorState } from '@openmrs/esm-patient-common-lib';
import { formatDate, useLayoutType } from '@openmrs/esm-framework';
import { usePatientPictHistory } from './pict.resource';
import PictStatusTag from './pict-status-tag.component';
import styles from './pict-summary-card.scss';

interface PictSummaryCardProps {
  patientUuid?: string;
  patient?: fhir.Patient;
}

/** Patient chart summary card with the patient's HIV test results recorded at the PICT corner. */
const PictSummaryCard: React.FC<PictSummaryCardProps> = ({ patientUuid, patient }) => {
  const { t } = useTranslation();
  const isTablet = useLayoutType() === 'tablet';
  const resolvedPatientUuid = patientUuid ?? patient?.id;
  const { history, error, isLoading, isValidating } = usePatientPictHistory(resolvedPatientUuid);

  const headerTitle = t('pictCardTitle', 'HIV testing (PICT)');

  if (isLoading) {
    return (
      <div className={styles.widgetCard}>
        <DataTableSkeleton role="progressbar" showHeader={false} showToolbar={false} />
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.widgetCard}>
        <ErrorState error={error} headerTitle={headerTitle} />
      </div>
    );
  }

  if (!history.length) {
    return (
      <div className={styles.widgetCard}>
        <EmptyState displayText={t('pictRecordsLowercase', 'HIV test records')} headerTitle={headerTitle} />
      </div>
    );
  }

  const headers = [
    { key: 'date', header: t('date', 'Date') },
    { key: 'result', header: t('pictResult', 'Result') },
    { key: 'provider', header: t('pictRecordedBy', 'Recorded by') },
  ];

  const rows = history.map((entry) => ({
    id: entry.encounterUuid,
    date: entry.date ? formatDate(new Date(entry.date), { time: false }) : '--',
    result: <PictStatusTag status={entry.status} retestDate={entry.retestDate} />,
    provider: entry.provider ?? '--',
  }));

  return (
    <div className={styles.widgetCard}>
      <CardHeader title={headerTitle}>
        <span>{isValidating ? <InlineLoading /> : null}</span>
      </CardHeader>
      <DataTable rows={rows} headers={headers} size={isTablet ? 'lg' : 'sm'} useZebraStyles>
        {({ rows: dataRows, headers: dataHeaders, getHeaderProps, getTableProps }) => (
          <TableContainer>
            <Table {...getTableProps()} aria-label={headerTitle}>
              <TableHead>
                <TableRow>
                  {dataHeaders.map((header) => (
                    <TableHeader {...getHeaderProps({ header })} key={header.key}>
                      {header.header}
                    </TableHeader>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {dataRows.map((row) => (
                  <TableRow key={row.id}>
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
    </div>
  );
};

export default PictSummaryCard;
