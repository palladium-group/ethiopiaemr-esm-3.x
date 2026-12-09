import { useAppContext, useConfig, useDefineAppContext } from '@openmrs/esm-framework';
import React, { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckmarkFilled, EventSchedule, Home, User } from '@carbon/react/icons';
import type { WardConfigObject } from '../../config-schema';
import { useIpdDischargeEncounter } from '../../hooks/useIpdDischargeEncounter';
import WardPatientsTable from '../../ward-patients/ward-patients-table';
import { WARD_PATIENTS_TAB_INDEX } from '../../ward-patients/ward-patients-slots';
import AddPatientToWardButton from '../../ward-view/default-ward/add-patient-to-ward-button.component';
import DefaultWardBeds from '../../ward-view/default-ward/default-ward-beds.component';
import DefaultWardPatientCardHeader from '../../ward-view/default-ward/default-ward-patient-card-header.component';
import DefaultWardUnassignedPatients from '../../ward-view/default-ward/default-ward-unassigned-patients.component';
import Filters from '../../ward-view/linelist-wards/Filters';
import Header from '../../ward-view/linelist-wards/Header';
import Metrics, { type Metric } from '../../ward-view/linelist-wards/Metrics';
import Ward from '../../ward-view/ward.component';
import WardViewContentWrapper from '../../ward-view/ward-view-content-wrapper';
import { resetWardViewUi, updateWardViewUi } from '../../ward-view/ward-view-ui.store';
import { WardListError } from '../admitted-patients/ward-list-error.component';
import type { WardViewContext } from '../admitted-patients/ward.types';
import { useAllWardsPatientGrouping } from './use-all-wards-patient-grouping';

const AllWardsView: React.FC = () => {
  const { t } = useTranslation();
  const wardPatientGroupDetails = useAllWardsPatientGrouping();

  useDefineAppContext<WardViewContext>('ward-view-context', {
    wardPatientGroupDetails,
    WardPatientHeader: DefaultWardPatientCardHeader as WardViewContext['WardPatientHeader'],
    allWards: true,
  });

  useEffect(() => {
    resetWardViewUi();
  }, []);

  return (
    <>
      <Header title={t('allWards', 'All wards')} showWardNavigation={false} actions={<AddPatientToWardButton />}>
        <Filters inline />
      </Header>
      {wardPatientGroupDetails.error && !wardPatientGroupDetails.isLoading ? (
        <WardListError
          title={t('unableToLoadWardLists', 'Unable to load ward lists')}
          onRetry={() => wardPatientGroupDetails.mutate?.()}
        />
      ) : null}
      <AllWardsMetrics />
      <WardViewContentWrapper
        cardView={<Ward wardBeds={<DefaultWardBeds />} wardUnassignedPatients={<DefaultWardUnassignedPatients />} />}
        tableView={<WardPatientsTable />}
      />
    </>
  );
};

const AllWardsMetrics: React.FC = () => {
  const { t } = useTranslation();
  const config = useConfig<WardConfigObject>();
  const { totalCount: dischargedPatients } = useIpdDischargeEncounter();
  const { wardPatientGroupDetails } = useAppContext<WardViewContext>('ward-view-context') ?? {};
  const { bedLayouts, wardAdmittedPatientsWithBed, inpatientRequestResponse } = wardPatientGroupDetails ?? {};

  const { admittedPatients, dischargeInPatients } = useMemo(() => {
    let admitted = 0;
    let dischargeIn = 0;
    bedLayouts?.forEach((bedLayout) => {
      for (const patient of bedLayout.patients ?? []) {
        const admission = wardAdmittedPatientsWithBed?.get(patient.uuid);
        const hasDischarge = admission?.visit?.encounters?.some(
          (encounter) => encounter.encounterType?.uuid === config.ipdDischargeEncounterTypeUuid,
        );
        if (hasDischarge) {
          dischargeIn++;
        } else {
          admitted++;
        }
      }
    });
    return { admittedPatients: admitted, dischargeInPatients: dischargeIn };
  }, [bedLayouts, config.ipdDischargeEncounterTypeUuid, wardAdmittedPatientsWithBed]);

  const cards = useMemo<Array<Metric>>(() => {
    const openTab = (tab: number) => () => updateWardViewUi({ selectedTab: tab, view: 'list' });
    return [
      {
        label: t('awaitingAdmission', 'Awaiting Admission'),
        value: `${inpatientRequestResponse?.inpatientRequests?.length ?? 0}`,
        icon: <User size={20} />,
        tone: 'blue',
        onClick: openTab(WARD_PATIENTS_TAB_INDEX.awaitingAdmission),
      },
      {
        label: t('admitted', 'Admitted'),
        value: `${admittedPatients}`,
        icon: <CheckmarkFilled size={20} />,
        tone: 'green',
        onClick: openTab(WARD_PATIENTS_TAB_INDEX.admitted),
      },
      {
        label: t('dischargeIn', 'Discharge In'),
        value: `${dischargeInPatients}`,
        icon: <EventSchedule size={20} />,
        tone: 'orange',
        onClick: openTab(WARD_PATIENTS_TAB_INDEX.dischargeIn),
      },
      {
        label: t('discharged', 'Discharged'),
        value: `${dischargedPatients ?? 0}`,
        icon: <Home size={20} />,
        tone: 'purple',
        onClick: openTab(WARD_PATIENTS_TAB_INDEX.discharged),
      },
    ];
  }, [
    admittedPatients,
    dischargeInPatients,
    dischargedPatients,
    inpatientRequestResponse?.inpatientRequests?.length,
    t,
  ]);

  return <Metrics metrics={cards} />;
};

export default AllWardsView;
