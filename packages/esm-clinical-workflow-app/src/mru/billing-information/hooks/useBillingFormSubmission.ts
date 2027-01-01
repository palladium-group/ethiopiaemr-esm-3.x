import { useCallback, useEffect, useState } from 'react';
import { showSnackbar, useConfig, useSession } from '@openmrs/esm-framework';
import type { TFunction } from 'i18next';
import {
  type BillingFormData,
  type PendingBillingOperation,
  createBillingInformationVisitAttribute,
  updateVisitWithBillingInformation,
  createCashierBill,
  findExistingVisitConsultationBill,
  findMatchingServicePrice,
  loadPendingBillingOperation,
  saveLastConsultationDate,
  savePendingBillingOperation,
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
    startDatetime?: string;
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
  const [pendingBill, setPendingBill] = useState<PendingBillingOperation | null>(() =>
    loadPendingBillingOperation(activeVisit?.uuid),
  );

  useEffect(() => {
    setPendingBill(loadPendingBillingOperation(activeVisit?.uuid));
  }, [activeVisit?.uuid]);

  const updatePendingBill = useCallback(
    (next: PendingBillingOperation | null) => {
      setPendingBill(next);
      savePendingBillingOperation(next, activeVisit?.uuid);
    },
    [activeVisit?.uuid],
  );

  const handleSubmit = useCallback(
    async (data: BillingFormData) => {
      const notify = (kind: 'warning' | 'error' | 'success', title: string, subtitle: string) =>
        showSnackbar({
          title,
          subtitle,
          kind,
          isLowContrast: true,
          timeoutInMs: kind === 'error' ? 7000 : kind === 'warning' ? 6000 : 5000,
        });

      if (!activeVisit?.uuid) {
        notify(
          'warning',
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
      let activePendingBill = pendingBill ?? loadPendingBillingOperation(activeVisit.uuid);

      try {
        if (requiresBill && data.billableItem) {
          const billableItemPrice = findMatchingServicePrice(
            data.billableItem.service,
            data.billingTypeUuid,
            data.billableItem.price,
          );

          if (!billableItemPrice) {
            notify(
              'warning',
              t('billNotCreated', 'Bill Not Created'),
              t(
                'billableServiceTariffMismatch',
                'No configured price exists for the selected service under this payment method.',
              ),
            );
            return;
          }

          if (
            activePendingBill &&
            (activePendingBill.billingTypeUuid !== data.billingTypeUuid ||
              activePendingBill.serviceUuid !== data.billableItem.service.uuid ||
              activePendingBill.priceUuid !== billableItemPrice.uuid)
          ) {
            notify(
              'warning',
              t('unresolvedBillingLockedTitle', 'Unresolved Billing Operation'),
              t(
                'unresolvedBillingLockedMessage',
                'A bill has already been created for this visit. Complete saving the original billing details before changing the payment method, service, or tariff.',
              ),
            );
            return;
          }

          if (!activePendingBill) {
            if (!cashierUuid) {
              notify(
                'warning',
                t('billNotCreated', 'Bill Not Created'),
                t(
                  'cashierRequiredForBill',
                  'Your user account is not linked to a provider/cashier profile, so a bill could not be created. Billing was not saved.',
                ),
              );
              return;
            }

            let existingBill: { uuid: string } | null = null;
            try {
              existingBill = await findExistingVisitConsultationBill(
                patientUuid,
                data.billableItem.service.uuid,
                activeVisit.startDatetime,
              );
            } catch (lookupError) {
              notify(
                'error',
                t('errorVerifyingBillTitle', 'Could Not Verify Existing Bills'),
                t(
                  'errorVerifyingBillRetry',
                  'Could not check for existing bills before creating a new one: {{error}}. Please retry to avoid duplicate billing.',
                  { error: getErrorMessage(lookupError) || t('unknownError', 'Unknown error') },
                ),
              );
              return;
            }

            let billUuid = existingBill?.uuid;
            if (!existingBill) {
              try {
                const billResponse = await createCashierBill(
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
                billUuid = billResponse?.data?.uuid;
              } catch (billError) {
                notify(
                  'error',
                  t('errorCreatingBillTitle', 'Error Creating Bill'),
                  t(
                    'errorCreatingBillRetry',
                    'Error creating bill: {{error}}. Visit billing information was not saved; retrying will check for any bill already created on the server.',
                    { error: getErrorMessage(billError) || t('unknownError', 'Unknown error') },
                  ),
                );
                return;
              }
            }

            activePendingBill = {
              visitUuid: activeVisit.uuid,
              billUuid,
              billingTypeUuid: data.billingTypeUuid,
              serviceUuid: data.billableItem.service.uuid,
              priceUuid: billableItemPrice.uuid,
            };
            updatePendingBill(activePendingBill);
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
          const hadBill = Boolean(requiresBill && activePendingBill);
          updatePendingBill(null);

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

          notify(
            'success',
            hadBill
              ? t('billCreated', 'Bill Created')
              : t('updateVisitWithBillingInfo', 'Update Visit With Billing Information'),
            hadBill
              ? t('billAndVisitSavedSuccess', 'Bill created and visit billing information saved successfully')
              : t('updateVisitWithBillingInfoSuccess', 'Update Visit With Billing Information Success'),
          );
          mutateVisit();
          closeWorkspaceWithSavedChanges();
        }
      } catch (error) {
        const errorMessage = getErrorMessage(error) || t('unknownError', 'Unknown error');
        const hasPendingBill = Boolean(requiresBill && activePendingBill);
        notify(
          'error',
          hasPendingBill ? t('partialBillingSaveErrorTitle', 'Bill Created, Visit Update Failed') : t('error', 'Error'),
          hasPendingBill
            ? t(
                'partialBillingSaveError',
                'The bill was created, but saving billing information to the visit failed: {{error}}. Click Save & Close to retry without creating a duplicate bill.',
                { error: errorMessage },
              )
            : t('errorUpdatingBillingInformation', 'Error updating billing information: {{error}}', {
                error: errorMessage,
              }),
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      activeVisit?.uuid,
      activeVisit?.startDatetime,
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
      pendingBill,
      updatePendingBill,
    ],
  );

  return { handleSubmit, isSubmitting, pendingBill };
};
