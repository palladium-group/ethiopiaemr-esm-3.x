import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@carbon/react';
import {
  showSnackbar,
  useConfig,
  userHasAccess,
  useLayoutType,
  useSession,
  Workspace2,
  type Visit,
} from '@openmrs/esm-framework';
import {
  useLaunchWorkspaceRequiringVisit,
  usePatientChartStore,
  type PatientWorkspace2DefinitionProps,
} from '@openmrs/esm-patient-common-lib';
import { type PathologyConfig, type PathologyRequestFormOption } from '../config-schema';
import { PATHOLOGY_ORDER_PRIVILEGE, SPECIAL_ORDER_FORM_ENTRY_WORKSPACE } from '../constants';
import { buildSpecialOrderFormLaunchProps } from './special-order-form-launch.resource';
import styles from './pathology-order.workspace.scss';

export type PathologyOrderWorkspaceProps = PatientWorkspace2DefinitionProps<
  {
    patientUuid?: string;
    patient?: fhir.Patient;
    visitContext?: Visit;
  },
  {}
>;

/**
 * Pathology Orders workspace: choose a service area, then open its request form.
 * The form Sample type answer selects which TestOrder is created after save.
 */
export default function PathologyOrderWorkspace({ groupProps, workspaceProps }: PathologyOrderWorkspaceProps) {
  const { t } = useTranslation();
  const isTablet = useLayoutType() === 'tablet';
  const session = useSession();
  const canOrderPathology = userHasAccess(PATHOLOGY_ORDER_PRIVILEGE, session?.user ?? { privileges: [], roles: [] });
  const { pathologyRequestForms, careSettingUuid } = useConfig<PathologyConfig>();
  const patientUuid = workspaceProps?.patientUuid ?? groupProps?.patientUuid ?? groupProps?.patient?.id;
  const patient = workspaceProps?.patient ?? groupProps?.patient;
  // The visit open in the patient chart now. "Record Orders" may have been clicked
  // with no visit open, so the visit it passed can be empty even after the user
  // picked one; the request form saves its encounter into this visit.
  const { visitContext: chartVisitContext } = usePatientChartStore(patientUuid);
  const visitContext = chartVisitContext ?? workspaceProps?.visitContext ?? groupProps?.visitContext;
  const launchSpecialOrderForm = useLaunchWorkspaceRequiringVisit(patientUuid, SPECIAL_ORDER_FORM_ENTRY_WORKSPACE);

  const options = useMemo(
    () => pathologyRequestForms?.filter((option) => option?.id && option?.formUuid) ?? [],
    [pathologyRequestForms],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const openFormForOption = useCallback(
    (option: PathologyRequestFormOption) => {
      if (!patientUuid || !canOrderPathology) {
        if (!canOrderPathology) {
          showSnackbar({
            kind: 'error',
            title: t('cannotOpenPathologyForm', 'Cannot open the pathology order form'),
            subtitle: t('pathologyOrderNotPermitted', 'You do not have permission to place a pathology order.'),
          });
        }
        return;
      }

      if (!option.formUuid) {
        showSnackbar({
          kind: 'error',
          title: t('cannotOpenPathologyForm', 'Cannot open the pathology order form'),
          subtitle: t('pathologyFormNotConfigured', 'No pathology order form has been configured.'),
        });
        return;
      }

      setSelectedId(option.id);

      const workspaceLaunchProps = buildSpecialOrderFormLaunchProps({
        serviceAreaLabel: option.label,
        formUuid: option.formUuid,
        sampleTypeConceptUuid: option.sampleTypeConceptUuid,
        sampleTypeToOrderConcept: option.sampleTypeToOrderConcept ?? [],
        careSettingUuid,
        patientUuid,
        visitContext,
        ordererUuid: session?.currentProvider?.uuid,
        t,
      });

      launchSpecialOrderForm(
        workspaceLaunchProps,
        { patient, patientUuid, visitContext },
        { patient, patientUuid, visitContext },
      );
    },
    [
      canOrderPathology,
      careSettingUuid,
      launchSpecialOrderForm,
      patient,
      patientUuid,
      session?.currentProvider?.uuid,
      t,
      visitContext,
    ],
  );

  return (
    <Workspace2 title={t('pathologyOrders', 'Pathology orders')}>
      <div className={styles.container}>
        {!canOrderPathology ? (
          <p className={styles.empty}>
            {t('pathologyOrderNotPermitted', 'You do not have permission to place a pathology order.')}
          </p>
        ) : (
          <>
            <p className={styles.sectionLabel}>{t('serviceArea', 'Service area')} *</p>
            {options.length > 0 ? (
              <div className={styles.typeOfSampleSwitcher} role="group" aria-label={t('serviceArea', 'Service area')}>
                {options.map((option) => {
                  const selected = selectedId === option.id;
                  return (
                    <Button
                      key={option.id}
                      kind={selected ? 'primary' : 'ghost'}
                      size={isTablet ? 'lg' : 'md'}
                      className={`${styles.typeOfSampleButton} ${
                        selected ? styles.typeOfSampleButtonSelected : styles.typeOfSampleButtonUnselected
                      }`}
                      onClick={() => openFormForOption(option)}>
                      {option.label}
                    </Button>
                  );
                })}
              </div>
            ) : (
              <p className={styles.empty}>
                {t('noPathologyRequestFormsConfigured', 'No pathology request forms have been configured.')}
              </p>
            )}
          </>
        )}
      </div>
    </Workspace2>
  );
}
