import { useCallback, useEffect, useRef, useState } from 'react';
import { showSnackbar, useConfig, useSession } from '@openmrs/esm-framework';
import type { TFunction } from 'i18next';
import {
  type BillingFormData,
  createBillingInformationVisitAttribute,
  updateVisitWithBillingInformation,
  createCashierBill,
  findMatchingServicePrice,
  saveLastConsultationDate,
} from '../billing-information.resource';
import { getErrorMessage } from '../../../triage/triage-queue-assignment.resource';
import type { ClinicalWorkflowConfig } from '../../../config-schema';

type VisitAttribute = {
  uuid: string;
  attributeType: {
    uuid: string;
  };
  value: string;
};

type UseBillingFormSubmissionParams = {
  activeVisit?: {
    uuid?: string;
    attributes?: VisitAttribute[];
  };
  billingVisitAttributeTypes: ClinicalWorkflowConfig['billingVisitAttributeTypes'];
  billingTypes?: Array<{ uuid: string; name?: string }>;
  mutateVisit: () => void;
  closeWorkspaceWithSavedChanges: () => void;
  t: TFunction;
  patientUuid: string;
  isEditMode?: boolean;
};

/**
 * Hook to handle billing form submission
 */
export const useBillingFormSubmission = ({
  activeVisit,
  billingVisitAttributeTypes,
  billingTypes,
  mutateVisit,
  closeWorkspaceWithSavedChanges,
  t,
  patientUuid,
  isEditMode = false,
}: UseBillingFormSubmissionParams) => {
  const { currentProvider } = useSession();
  const { cardValidity } = useConfig<ClinicalWorkflowConfig>();
  const cashierUuid = currentProvider?.uuid;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const createdBillKeyRef = useRef<string | null>(null);

  useEffect(() => {
    createdBillKeyRef.current = null;
  }, [activeVisit?.uuid]);

  const handleSubmit = useCallback(
    async (data: BillingFormData) => {
      const warn = (title: string, subtitle: string) =>
        showSnackbar({ title, subtitle, kind: 'warning', isLowContrast: true, timeoutInMs: 6000 });

      if (!activeVisit?.uuid) {
        warn(
          t('cannotSaveBillingInfo', 'Cannot save billing information'),
          t(
            'noActiveVisitWarning',
            'This patient does not have an active visit. Start a visit before saving billing information.',
          ),
        );
        return;
      }

      setIsSubmitting(true);
      const requiresBill =
        !isEditMode && Boolean(data.billableItem?.id && data.billableItem?.text && data.billableItem?.service);

      try {
        if (requiresBill && data.billableItem) {
          const billableItemPrice = findMatchingServicePrice(
            data.billableItem.service,
            data.billingTypeUuid,
            data.billableItem.price,
          );

          if (!billableItemPrice) {
            warn(
              t('billNotCreated', 'Bill Not Created'),
              t(
                'billableServiceTariffMismatch',
                'No configured price exists for the selected service under this payment method.',
              ),
            );
            return;
          }

          if (!cashierUuid) {
            warn(
              t('billNotCreated', 'Bill Not Created'),
              t(
                'cashierRequiredForBill',
                'Your user account is not linked to a provider/cashier profile, so a bill could not be created. Billing was not saved.',
              ),
            );
            return;
          }

          const billKey = `${activeVisit.uuid}:${data.billableItem.service.uuid}:${billableItemPrice.uuid}`;
          if (createdBillKeyRef.current !== billKey) {
            try {
              await createCashierBill(
                {
                  id: data.billableItem.id,
                  text: data.billableItem.text,
                  service: data.billableItem.service,
                  price: billableItemPrice,
                },
                patientUuid,
                data.cashPointUuid,
                cashierUuid,
              );
              createdBillKeyRef.current = billKey;
            } catch (billError) {
              showSnackbar({
                title: t('errorCreatingBillTitle', 'Error Creating Bill'),
                subtitle: t(
                  'errorCreatingBillRetry',
                  'Error creating bill: {{error}}. Visit billing information was not saved so you can retry safely.',
                  {
                    error: getErrorMessage(billError) || t('unknownError', 'Unknown error'),
                  },
                ),
                kind: 'error',
                isLowContrast: true,
                timeoutInMs: 7000,
              });
              return;
            }
          }
        }

        // Update visit attributes
        const visitAttributePayload = createBillingInformationVisitAttribute(data, billingVisitAttributeTypes);
        const response = await updateVisitWithBillingInformation(
          visitAttributePayload,
          activeVisit.uuid,
          activeVisit.attributes as VisitAttribute[] | undefined,
        );

        if (response.status === 200) {
          const hadBill = Boolean(requiresBill && createdBillKeyRef.current);
          createdBillKeyRef.current = null;

          // Only record consultation date in MRU after billing succeeds for non-cash payment methods.
          // Cash/Paying patients must pay at the cashier before their consultation date is updated.
          const selectedMode = billingTypes?.find((type) => type.uuid === data.billingTypeUuid);
          const isNonCash = Boolean(selectedMode?.name && !/cash|paying/i.test(selectedMode.name));

          if (isNonCash && cardValidity?.lastConsultationDateAttributeTypeUuid && data.billableItem) {
            try {
              await saveLastConsultationDate(patientUuid, cardValidity.lastConsultationDateAttributeTypeUuid);
            } catch (cardErr) {
              console.error('Failed to update last consultation date attribute', cardErr);
            }
          }

          showSnackbar({
            title: hadBill
              ? t('billCreated', 'Bill Created')
              : t('updateVisitWithBillingInfo', 'Update Visit With Billing Information'),
            subtitle: hadBill
              ? t('billAndVisitSavedSuccess', 'Bill created and visit billing information saved successfully')
              : t('updateVisitWithBillingInfoSuccess', 'Update Visit With Billing Information Success'),
            kind: 'success',
            isLowContrast: true,
            timeoutInMs: 5000,
          });
          mutateVisit();
          closeWorkspaceWithSavedChanges();
        }
      } catch (error) {
        const errorMessage = getErrorMessage(error) || t('unknownError', 'Unknown error');
        const hasPendingBill = Boolean(requiresBill && createdBillKeyRef.current);
        showSnackbar({
          title: hasPendingBill
            ? t('partialBillingSaveErrorTitle', 'Bill Created, Visit Update Failed')
            : t('error', 'Error'),
          subtitle: hasPendingBill
            ? t(
                'partialBillingSaveError',
                'The bill was created, but saving billing information to the visit failed: {{error}}. Click Save & Close to retry without creating a duplicate bill.',
                { error: errorMessage },
              )
            : t('errorUpdatingBillingInformation', 'Error updating billing information: {{error}}', {
                error: errorMessage,
              }),
          kind: 'error',
          isLowContrast: true,
          timeoutInMs: 7000,
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      activeVisit?.uuid,
      activeVisit?.attributes,
      billingVisitAttributeTypes,
      mutateVisit,
      closeWorkspaceWithSavedChanges,
      t,
      patientUuid,
      cashierUuid,
      isEditMode,
      billingTypes,
      cardValidity?.lastConsultationDateAttributeTypeUuid,
    ],
  );

  return { handleSubmit, isSubmitting };
};
