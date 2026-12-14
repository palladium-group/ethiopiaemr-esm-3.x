import React, { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { OverflowMenuItem } from '@carbon/react';
import { showSnackbar, useConfig, userHasAccess, useSession } from '@openmrs/esm-framework';
import { useLaunchWorkspaceRequiringVisit, usePatientChartStore } from '@openmrs/esm-patient-common-lib';
import type { ClinicalWorkflowConfig } from '../config-schema';
import { useActiveVisitWithEncounters, visitHasMainDiagnosis } from '../patient-notes/visit-main-diagnosis.resource';
import { Permissions } from '../permission/permissions.constants';
import styles from './action-button.scss';
import { usePatientChartAdmissionStatus } from './use-patient-chart-admission-status';

interface AdmissionDischargeOverflowMenuItemProps {
  patient: fhir.Patient;
  closeMenu?: () => void;
}

/**
 * Patient chart overflow action that opens the Admission Discharge form.
 * Enabled only for an active inpatient visit that has a main diagnosis and has not already been discharged.
 */
const AdmissionDischargeOverflowMenuItem: React.FC<AdmissionDischargeOverflowMenuItemProps> = ({
  patient,
  closeMenu,
}) => {
  const { t } = useTranslation();
  const { inPatientVisitTypeUuid, inpatientDischargeFormUuid, inpatientDischargeFormName, visitNoteConfig } =
    useConfig<ClinicalWorkflowConfig>();
  const session = useSession();
  const patientUuid = patient?.id ?? '';
  const isDeceased = Boolean(patient?.deceasedDateTime);
  const { visitContext, patient: chartPatient } = usePatientChartStore(patientUuid);
  const { activeVisit, isLoadingVisit, isLoadingEmrConfiguration, isDischarged, refresh } =
    usePatientChartAdmissionStatus(patientUuid);
  const { visitWithEncounters, isLoading: isLoadingVisitDiagnoses } = useActiveVisitWithEncounters(
    patientUuid,
    activeVisit?.uuid,
  );

  const isInpatientVisit = Boolean(
    activeVisit?.visitType?.uuid && activeVisit.visitType.uuid === inPatientVisitTypeUuid,
  );
  const hasMainDiagnosis = useMemo(
    () => visitHasMainDiagnosis(visitWithEncounters, visitNoteConfig?.mainDiagnosisAttributeTypeUuid ?? ''),
    [visitNoteConfig?.mainDiagnosisAttributeTypeUuid, visitWithEncounters],
  );
  const isDischargeStatusLoading =
    isLoadingVisit || (isLoadingEmrConfiguration && !isDischarged) || (isInpatientVisit && isLoadingVisitDiagnoses);
  const isDischargeDisabled = isDischargeStatusLoading || !isInpatientVisit || isDischarged || !hasMainDiagnosis;
  const dischargeDisabledMessage = isDischarged
    ? t('patientAlreadyDischarged', 'This patient has already been discharged')
    : !isInpatientVisit
    ? t(
        'admissionDischargeRequiresInpatientVisit',
        'An active inpatient visit is required before discharging a patient',
      )
    : t(
        'dischargeRequiresMainDiagnosis',
        'A main diagnosis must be set on the current visit before discharging a patient',
      );

  const launchAdmissionDischargeForm = useLaunchWorkspaceRequiringVisit(patientUuid, 'patient-form-entry-workspace');

  const handleClick = useCallback(() => {
    if (!isInpatientVisit || isDischarged || !hasMainDiagnosis) {
      return;
    }

    if (!inpatientDischargeFormUuid) {
      showSnackbar({
        title: t('errorLaunchingAdmissionDischargeForm', 'Error launching Admission Discharge form'),
        kind: 'error',
        isLowContrast: false,
        subtitle: t('admissionDischargeFormNotConfigured', 'Admission Discharge form is not configured'),
      });
      return;
    }

    const workspaceProps = {
      workspaceTitle: inpatientDischargeFormName || t('dischargePatient', 'Discharge Patient'),
      form: { uuid: inpatientDischargeFormUuid },
      encounterUuid: '',
      handlePostResponse: () => {
        refresh();
      },
    };

    const groupProps = {
      patient: chartPatient,
      patientUuid,
      visitContext,
    };

    launchAdmissionDischargeForm(workspaceProps, {}, groupProps);
    closeMenu?.();
  }, [
    chartPatient,
    closeMenu,
    hasMainDiagnosis,
    inpatientDischargeFormName,
    inpatientDischargeFormUuid,
    isDischarged,
    isInpatientVisit,
    launchAdmissionDischargeForm,
    patientUuid,
    refresh,
    t,
    visitContext,
  ]);

  const canDischargePatient = userHasAccess(Permissions.ViewClinicalForms, session?.user);

  if (!patientUuid || isDeceased || !canDischargePatient) {
    return null;
  }

  const menuItem = (
    <OverflowMenuItem
      className={styles.menuitem}
      closeMenu={isDischargeDisabled ? undefined : closeMenu}
      disabled={isDischargeDisabled}
      itemText={t('dischargePatient', 'Discharge Patient')}
      onClick={handleClick}
    />
  );

  if (isDischargeDisabled && !isDischargeStatusLoading) {
    return (
      <span className={styles.menuitemTooltipWrapper} title={dischargeDisabledMessage}>
        {menuItem}
      </span>
    );
  }

  return menuItem;
};

export default AdmissionDischargeOverflowMenuItem;
