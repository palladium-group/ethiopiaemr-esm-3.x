import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@carbon/react';
import {
  getGlobalStore,
  launchWorkspace2,
  showSnackbar,
  useConfig,
  userHasAccess,
  useLayoutType,
  useSession,
  Workspace2,
  type Visit,
} from '@openmrs/esm-framework';
import { useStartVisitIfNeeded, type PatientWorkspace2DefinitionProps } from '@openmrs/esm-patient-common-lib';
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

const PATIENT_CHART_STORE = 'patient-chart-global-store';
const VISIT_WAIT_MS = 5000;

/**
 * The patient's open visit as the patient chart holds it right now. Read from the
 * chart's store rather than from render-time values, which still hold the visit from
 * before the user was asked to pick or start one. The store sets the patient and the
 * visit separately, so while switching patients it can hold the previous patient's
 * visit; a visit is accepted only if it belongs to this patient and is still open.
 * Pathology orders go into open visits only. A visit that was just started can reach
 * the store a moment later, so this waits briefly for it.
 */
function currentChartVisit(patientUuid: string): Promise<Visit | null> {
  const store = getGlobalStore<{ patientUuid: string; visitContext: Visit | null }>(PATIENT_CHART_STORE);
  const visitOf = (state) => {
    const visit = state?.patientUuid === patientUuid ? state?.visitContext : null;
    return visit && visit.patient?.uuid === patientUuid && !visit.stopDatetime ? visit : null;
  };
  const now = visitOf(store?.getState());
  if (now || !store) {
    return Promise.resolve(now);
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      unsubscribe();
      resolve(null);
    }, VISIT_WAIT_MS);
    const unsubscribe = store.subscribe((state) => {
      const visit = visitOf(state);
      if (visit) {
        clearTimeout(timer);
        unsubscribe();
        resolve(visit);
      }
    });
  });
}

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
  const startVisitIfNeeded = useStartVisitIfNeeded(patientUuid);

  const options = useMemo(
    () => pathologyRequestForms?.filter((option) => option?.id && option?.formUuid) ?? [],
    [pathologyRequestForms],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const openFormForOption = useCallback(
    async (option: PathologyRequestFormOption) => {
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

      // Ask for a visit first, then use the one the chart holds afterwards: the request
      // form saves its encounter into this visit, and the visit known when the panel
      // opened may since have ended.
      if (!(await startVisitIfNeeded())) {
        return;
      }
      const visitContext = await currentChartVisit(patientUuid);
      if (!visitContext) {
        showSnackbar({
          kind: 'error',
          title: t('cannotOpenPathologyForm', 'Cannot open the pathology order form'),
          subtitle: t('pathologyOrderNeedsVisit', 'Start or choose an open visit before ordering.'),
        });
        return;
      }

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

      launchWorkspace2(
        SPECIAL_ORDER_FORM_ENTRY_WORKSPACE,
        workspaceLaunchProps,
        { patient, patientUuid, visitContext },
        { patient, patientUuid, visitContext },
      );
    },
    [canOrderPathology, careSettingUuid, patient, patientUuid, session?.currentProvider?.uuid, startVisitIfNeeded, t],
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
