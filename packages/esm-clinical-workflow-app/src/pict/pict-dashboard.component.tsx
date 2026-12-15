import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  Button,
  DataTable,
  DataTableSkeleton,
  InlineNotification,
  Search,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import { Edit, Launch } from '@carbon/react/icons';
import {
  age,
  ConfigurableLink,
  ExtensionSlot,
  formatTime,
  isDesktop,
  LaboratoryPictogram,
  PageHeader,
  useConfig,
  useLayoutType,
  useSession,
} from '@openmrs/esm-framework';
import type { ClinicalWorkflowConfig } from '../config-schema';
import { launchPictForm } from './pict-form';
import { type PictWorklistRow, usePictWorklist } from './pict.resource';
import PictStatusTag from './pict-status-tag.component';
import styles from './pict-dashboard.scss';

const patientChartUrl = '${openmrsSpaBase}/patient/${patientUuid}/chart';

function genderLabel(t: TFunction, gender?: string): string {
  switch (gender?.toLowerCase()) {
    case 'male':
    case 'm':
      return t('male', 'Male');
    case 'female':
    case 'f':
      return t('female', 'Female');
    default:
      return gender ?? '';
  }
}

function sentFromLabel(t: TFunction, row: PictWorklistRow): string {
  const time = row.triagedAt ? formatTime(new Date(row.triagedAt)) : '';
  switch (row.source) {
    case 'eligible':
      return t('pictTriageAt', 'Triage, {{time}}', { time });
    case 'requested':
      return t('pictTriageRequestedAt', 'Triage (wants test), {{time}}', { time });
    case 'retest':
      return t('pictRetestAppointment', 'Retest appointment');
    default:
      return t('pictWalkIn', 'PICT corner (on request)');
  }
}

const PictDashboard: React.FC = () => {
  const { t } = useTranslation();
  const { pict, visitTypeUuid } = useConfig<ClinicalWorkflowConfig>();
  const { sessionLocation } = useSession();
  const layout = useLayoutType();
  const size = isDesktop(layout) ? 'sm' : 'lg';
  const { rows, isLoading, error, appointmentsError } = usePictWorklist();
  const [searchString, setSearchString] = useState('');

  const filteredRows = useMemo(() => {
    const search = searchString.trim().toLowerCase();
    if (!search) {
      return rows;
    }
    return rows.filter(
      (row) => row.name.toLowerCase().includes(search) || row.identifier.toLowerCase().includes(search),
    );
  }, [rows, searchString]);

  const counts = useMemo(
    () => ({
      total: rows.length,
      waiting: rows.filter((row) => row.status === 'pending').length,
      tested: rows.filter((row) => ['positive', 'negative', 'inconclusive'].includes(row.status)).length,
    }),
    [rows],
  );

  const headers = [
    { key: 'name', header: t('patientName', 'Patient Name') },
    { key: 'identifier', header: t('identifier', 'Identifier') },
    { key: 'ageGender', header: t('pictAgeSex', 'Age / Sex') },
    { key: 'reason', header: t('pictSentFrom', 'Sent from') },
    { key: 'status', header: t('status', 'Status') },
    { key: 'action', header: '' },
  ];

  const openPictForm = (patientUuid: string, encounterUuid?: string) =>
    launchPictForm({
      patientUuid,
      pict,
      encounterUuid,
      sessionLocationUuid: sessionLocation?.uuid,
      visitTypeUuid,
    });

  // A patient found through search who is already on today's list opens today's PICT form, if there is one.
  const openPictFormForSearchedPatient = (patientUuid: string) =>
    openPictForm(patientUuid, rows.find((row) => row.patientUuid === patientUuid)?.pictEncounterUuid);

  const tableRows = filteredRows.map((row) => ({
    id: row.patientUuid,
    name: (
      <ConfigurableLink className={styles.link} to={patientChartUrl} templateParams={{ patientUuid: row.patientUuid }}>
        {row.name || '--'}
      </ConfigurableLink>
    ),
    identifier: row.identifier || '--',
    ageGender:
      [row.birthDate ? age(row.birthDate) : null, genderLabel(t, row.gender)].filter(Boolean).join(' · ') || '--',
    reason: sentFromLabel(t, row),
    status: <PictStatusTag status={row.status} retestDate={row.retestDate} />,
    action: (
      <Button
        kind={row.pictEncounterUuid ? 'ghost' : 'tertiary'}
        size="sm"
        renderIcon={row.pictEncounterUuid ? Edit : Launch}
        onClick={() => openPictForm(row.patientUuid, row.pictEncounterUuid)}>
        {row.pictEncounterUuid ? t('pictEditForm', 'Edit PICT form') : t('pictFillForm', 'Fill PICT form')}
      </Button>
    ),
  }));

  return (
    <div className={styles.container}>
      <PageHeader
        className={styles.pageHeader}
        title={t('pictCorner', 'PICT Corner')}
        illustration={<LaboratoryPictogram />}
      />

      <div className={styles.content}>
        <div className={styles.patientSearch}>
          <ExtensionSlot
            name="patient-search-bar-slot"
            state={{
              selectPatientAction: openPictFormForSearchedPatient,
              buttonProps: { kind: 'secondary' },
            }}
          />
        </div>

        <div className={styles.tableHeader}>
          <h4>{t('pictTodaysPatientsList', "Today's patients for HIV testing")}</h4>
          {!isLoading && !error && (
            <p className={styles.summary}>
              {t('pictSummary', '{{total}} patients · {{waiting}} waiting · {{tested}} tested', counts)}
            </p>
          )}
        </div>

        {error ? (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title={t('pictLoadError', 'Could not load the PICT list')}
            subtitle={error?.message}
          />
        ) : isLoading ? (
          <DataTableSkeleton role="progressbar" rowCount={5} columnCount={headers.length} showHeader={false} />
        ) : (
          <>
            {appointmentsError && (
              <InlineNotification
                kind="warning"
                lowContrast
                hideCloseButton
                title={t('pictRetestLoadError', "Today's retest appointments could not be loaded")}
                subtitle={t('pictRetestLoadErrorDetail', 'Patients coming only for a retest are not listed.')}
              />
            )}
            <Search
              labelText={t('pictSearch', 'Search by name or identifier')}
              placeholder={t('pictSearch', 'Search by name or identifier')}
              onChange={(event) => setSearchString(event.target.value)}
              value={searchString}
              size={size}
            />
            {filteredRows.length === 0 ? (
              <p className={styles.emptyState}>
                {rows.length === 0
                  ? t('pictNoPatientsToday', 'No patients have been sent for HIV testing today.')
                  : t('pictNoMatches', 'No patients match your search.')}
              </p>
            ) : (
              <DataTable rows={tableRows} headers={headers} size={size} useZebraStyles>
                {({ rows: dataRows, headers: dataHeaders, getHeaderProps, getTableProps }) => (
                  <TableContainer>
                    <Table {...getTableProps()}>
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
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default PictDashboard;
