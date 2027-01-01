import React, { useEffect } from 'react';
import { Button, ButtonSet, InlineLoading, Form, InlineNotification } from '@carbon/react';
import type { FieldErrors } from 'react-hook-form';
import dayjs from 'dayjs';
import {
  DefaultWorkspaceProps,
  ExtensionSlot,
  showSnackbar,
  usePatient,
  useConfig,
  useVisit,
  useSession,
} from '@openmrs/esm-framework';
import { useTranslation } from 'react-i18next';

import type { ClinicalWorkflowConfig } from '../../config-schema';
import { usePatientCardValidity } from '../../queue-room/usePatientCardValidity';
import { getErrorMessage } from '../../triage/triage-queue-assignment.resource';
import { collectFormErrorMessages, type BillingFormData } from './billing-information.resource';
import {
  usePaymentModes,
  useBillingForm,
  useBillingType,
  usePopulateBillingFormFromVisit,
  useBillingFormSubmission,
  useBillingFormHandlers,
  useCashPoints,
  useCbhiManualEntrySetting,
  useLastVisitPaymentMethod,
} from './hooks';
import {
  CbhiBillingAttributes,
  InsuranceBillingAttributes,
  ShiBillingAttributes,
  CreditCompanyBillingAttributes,
  PaymentModeSelector,
  BillableItemsSelection,
} from './components';
import {
  isCbhiPaymentMode,
  isShiPaymentMode,
  isInsurancePaymentMode,
  isCreditCompanyPaymentMode,
  CBHI_ATTRIBUTE_UUIDS,
  SHI_ATTRIBUTE_UUIDS,
  INSURANCE_ATTRIBUTE_UUIDS,
  CREDIT_COMPANY_ATTRIBUTE_UUIDS,
  hasAttributeValue,
} from './billing-constants';
import styles from './billing-information.scss';

type BillingInformationWorkspaceProps = DefaultWorkspaceProps & {
  patientUuid: string;
};

const BillingInformationWorkspace: React.FC<BillingInformationWorkspaceProps> = ({
  patientUuid,
  closeWorkspace,
  promptBeforeClosing,
  closeWorkspaceWithSavedChanges,
}) => {
  const { t } = useTranslation();
  const { patient, isLoading } = usePatient(patientUuid);
  const { activeVisit, mutate: mutateVisit } = useVisit(patientUuid);
  const { billingVisitAttributeTypes } = useConfig<ClinicalWorkflowConfig>();
  const { sessionLocation, currentProvider } = useSession();

  // Check if we're in edit mode (if visit has payment method attribute, it means billing info already exists)
  const isEditMode = activeVisit?.attributes?.some(
    (attr) => attr.attributeType.uuid === billingVisitAttributeTypes.paymentMethod,
  );

  // Custom hooks for data fetching
  const { billingTypes } = usePaymentModes();
  const { cashPoints, isLoading: isLoadingCashPoints, error: cashPointsError } = useCashPoints();
  const { isManualEntryEnabled: isCbhiManualEntryEnabled } = useCbhiManualEntrySetting();

  // Card validity and last visit payment method
  const { hasValidCard, cardExpiryDate } = usePatientCardValidity(patientUuid);
  const { lastVisitPaymentMethodUuid } = useLastVisitPaymentMethod(
    patientUuid,
    billingVisitAttributeTypes?.paymentMethod,
  );

  // Form management hook
  const {
    control,
    handleSubmit,
    watch,
    getValues,
    setValue,
    formState: { errors, isDirty, submitCount },
  } = useBillingForm(t, billingTypes, isEditMode, hasValidCard, isCbhiManualEntryEnabled);

  const formErrorMessages = collectFormErrorMessages(errors);

  const handleFormInvalid = (validationErrors: FieldErrors<BillingFormData>) => {
    const messages = collectFormErrorMessages(validationErrors);
    showSnackbar({
      title: t('cannotSaveBillingInfo', 'Cannot save billing information'),
      subtitle:
        messages.length > 0
          ? messages.join(' • ')
          : t('checkRequiredFields', 'Please complete all required billing fields and try again.'),
      kind: 'warning',
      isLowContrast: true,
      timeoutInMs: 7000,
    });
  };

  // Watch form values
  const billingTypeUuid = watch('billingTypeUuid');
  const attributes = watch('attributes') || {};

  // Billing type logic hook
  const { selectedBillingType } = useBillingType(billingTypes, billingTypeUuid);

  // Populate form from visit attributes
  usePopulateBillingFormFromVisit({
    activeVisit: activeVisit
      ? {
          uuid: activeVisit.uuid,
          attributes: activeVisit.attributes as Array<{
            uuid: string;
            attributeType: { uuid: string };
            value: string;
          }>,
        }
      : undefined,
    billingTypes,
    billingVisitAttributeTypes,
    setValue,
    hasValidCard,
    lastVisitPaymentMethodUuid,
  });

  // Form submission handler
  const {
    handleSubmit: handleFormSubmit,
    isSubmitting,
    pendingBill,
  } = useBillingFormSubmission({
    activeVisit: activeVisit
      ? {
          uuid: activeVisit.uuid,
          startDatetime: activeVisit.startDatetime,
          attributes: activeVisit.attributes as Array<{
            uuid: string;
            attributeType: { uuid: string };
            value: string;
          }>,
        }
      : undefined,
    billingVisitAttributeTypes,
    billingTypes,
    mutateVisit,
    closeWorkspaceWithSavedChanges,
    t,
    patientUuid,
    isEditMode,
  });

  // Form interaction handlers
  const { handleBillingTypeChange } = useBillingFormHandlers({
    billingTypeUuid,
    visitUuid: activeVisit?.uuid,
    getValues,
    setValue,
  });

  useEffect(() => {
    promptBeforeClosing(() => isDirty);
  }, [promptBeforeClosing, isDirty]);

  // Restore locked payment method if reopening an unresolved partial billing operation
  useEffect(() => {
    if (pendingBill && billingTypeUuid !== pendingBill.billingTypeUuid) {
      setValue('billingTypeUuid', pendingBill.billingTypeUuid, { shouldDirty: false });
    }
  }, [pendingBill, billingTypeUuid, setValue]);

  // Reset billable item when payment method changes (unless locked by an unresolved bill)
  useEffect(() => {
    if (!pendingBill) {
      setValue('billableItem', null, { shouldDirty: true });
    }
  }, [billingTypeUuid, pendingBill, setValue]);

  // Auto-select first cashpoint for the location when creating a bill
  useEffect(() => {
    if (sessionLocation?.uuid && cashPoints.length > 0) {
      const matchingCashPoint = cashPoints.find((cp) => cp.location?.uuid === sessionLocation.uuid);
      if (matchingCashPoint) {
        setValue('cashPointUuid', matchingCashPoint.uuid, { shouldDirty: false });
      } else if (cashPoints.length > 0) {
        // If no matching cashpoint, select the first one
        setValue('cashPointUuid', cashPoints[0].uuid, { shouldDirty: false });
      }
    }
  }, [sessionLocation?.uuid, cashPoints, setValue]);

  const notifications: Array<{ key: string; kind: 'warning' | 'error'; title: string; subtitle: string }> = [];
  if (!activeVisit?.uuid) {
    notifications.push({
      key: 'no-visit',
      kind: 'warning',
      title: t('noActiveVisit', 'No Active Visit'),
      subtitle: t(
        'noActiveVisitWarning',
        'This patient does not have an active visit. Start a visit before saving billing information.',
      ),
    });
  }
  if (!isEditMode && !hasValidCard) {
    if (cashPointsError) {
      notifications.push({
        key: 'cashpoint-error',
        kind: 'error',
        title: t('cashPointLoadError', 'Failed to Load Cash Points'),
        subtitle: t(
          'cashPointLoadErrorDetail',
          'Could not fetch cash points ({{error}}). Bills cannot be created until cash points are available.',
          {
            error: getErrorMessage(cashPointsError) || t('unknownError', 'Unknown error'),
            interpolation: { escapeValue: false },
          },
        ),
      });
    } else if (!isLoadingCashPoints && cashPoints.length === 0) {
      notifications.push({
        key: 'missing-cashpoint',
        kind: 'warning',
        title: t('missingCashPoint', 'No Cash Point Configured'),
        subtitle: t(
          'missingCashPointWarning',
          'No active cash points are configured. A bill cannot be created until an administrator adds a cash point.',
        ),
      });
    }
    if (!currentProvider?.uuid) {
      notifications.push({
        key: 'missing-provider',
        kind: 'warning',
        title: t('missingProvider', 'No Provider / Cashier Profile'),
        subtitle: t(
          'missingProviderWarning',
          'Your user account is not linked to a provider profile. A cashier bill cannot be created until a provider profile is linked.',
        ),
      });
    }
  }
  if (pendingBill) {
    notifications.push({
      key: 'pending-bill',
      kind: 'warning',
      title: t('unresolvedBillingLockedTitle', 'Unresolved Billing Operation'),
      subtitle: t(
        'unresolvedBillingBanner',
        'A bill has already been created for this visit, but visit billing details have not finished saving. Payment method and billable service are locked — click Save & Close to retry without creating a duplicate bill.',
      ),
    });
  }
  if (submitCount > 0 && formErrorMessages.length > 0) {
    notifications.push({
      key: 'form-errors',
      kind: 'warning',
      title: t('fixFormErrors', 'Please resolve the following before saving'),
      subtitle: formErrorMessages.join(' • '),
    });
  }

  if (isLoading) {
    return <InlineLoading status="active" iconDescription="Loading" description="Loading billing information..." />;
  }

  return (
    <>
      {patient && (
        <ExtensionSlot
          name="patient-header-slot"
          state={{
            patient,
            patientUuid: patientUuid,
            hideActionsOverflow: true,
          }}
        />
      )}
      <Form className={styles.form} onSubmit={handleSubmit(handleFormSubmit, handleFormInvalid)}>
        <div className={styles.billingInformationContainer}>
          {notifications.map(({ key, kind, title, subtitle }) => (
            <InlineNotification
              key={key}
              kind={kind}
              title={title}
              subtitle={subtitle}
              lowContrast
              hideCloseButton
              style={{ marginBottom: '1rem' }}
            />
          ))}

          {hasValidCard && (
            <InlineNotification
              kind="info"
              title={t('cardValid', 'Card Valid')}
              subtitle={t(
                'cardValidInfo',
                'Patient has a valid card until {{date}}. Consultation fee is not required.',
                {
                  date: cardExpiryDate ? dayjs(cardExpiryDate).format('DD MMM YYYY') : '',
                  interpolation: { escapeValue: false },
                },
              )}
              lowContrast
              style={{ marginBottom: '1rem' }}
            />
          )}

          <PaymentModeSelector
            billingTypes={billingTypes}
            selectedBillingTypeUuid={billingTypeUuid}
            onSelectBillingType={handleBillingTypeChange}
            t={t}
            disabled={Boolean(pendingBill)}
          />

          {/* CBHI */}
          {isCbhiPaymentMode(billingTypeUuid, selectedBillingType?.name) && (
            <CbhiBillingAttributes errors={errors} t={t} attributes={attributes} setValue={setValue} />
          )}

          {/* SHI */}
          {isShiPaymentMode(billingTypeUuid, selectedBillingType?.name) && (
            <ShiBillingAttributes errors={errors} t={t} attributes={attributes} setValue={setValue} />
          )}

          {/* Insurance */}
          {isInsurancePaymentMode(billingTypeUuid, selectedBillingType?.name) && (
            <InsuranceBillingAttributes errors={errors} t={t} attributes={attributes} setValue={setValue} />
          )}

          {/* Credit Company */}
          {isCreditCompanyPaymentMode(billingTypeUuid, selectedBillingType?.name) && (
            <CreditCompanyBillingAttributes errors={errors} t={t} attributes={attributes} setValue={setValue} />
          )}

          {/* Billable Items Selection */}
          <BillableItemsSelection
            control={control}
            errors={errors}
            t={t}
            selectedPaymentModeUuid={billingTypeUuid}
            isEditMode={isEditMode}
            isCardValid={hasValidCard}
            lockedServiceUuid={pendingBill?.serviceUuid}
          />
        </div>
        <ButtonSet className={styles.buttonSet}>
          <Button
            className={styles.button}
            kind="secondary"
            onClick={() => closeWorkspace()}
            disabled={isEditMode ? isSubmitting : false}>
            {t('discard', 'Discard')}
          </Button>
          <Button
            disabled={
              (!isDirty && !pendingBill) ||
              isSubmitting ||
              (isCbhiPaymentMode(billingTypeUuid, selectedBillingType?.name) &&
                !hasAttributeValue(attributes?.[CBHI_ATTRIBUTE_UUIDS.cbhiId] ?? attributes?.cbhiId)) ||
              (isShiPaymentMode(billingTypeUuid, selectedBillingType?.name) &&
                !hasAttributeValue(attributes?.[SHI_ATTRIBUTE_UUIDS.shiId] ?? attributes?.shiId)) ||
              (isInsurancePaymentMode(billingTypeUuid, selectedBillingType?.name) &&
                !hasAttributeValue(attributes?.[INSURANCE_ATTRIBUTE_UUIDS.insuranceId] ?? attributes?.insuranceId)) ||
              (isCreditCompanyPaymentMode(billingTypeUuid, selectedBillingType?.name) &&
                !hasAttributeValue(
                  attributes?.[CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompany] ?? attributes?.creditCompany,
                ))
            }
            className={styles.button}
            kind="primary"
            type="submit">
            {t('saveAndClose', 'Save & Close')}
          </Button>
        </ButtonSet>
      </Form>
    </>
  );
};

export default BillingInformationWorkspace;
