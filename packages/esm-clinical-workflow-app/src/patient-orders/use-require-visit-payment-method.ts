import { useConfig, useVisit } from '@openmrs/esm-framework';
import type { ClinicalWorkflowConfig } from '../config-schema';
import { getVisitPaymentModeUuid } from '../queue-room/visit-payment-mode';

const DEFAULT_PAYMENT_METHOD_ATTRIBUTE_TYPE_UUID = 'e6cb0c3b-04b0-4117-9bc6-ce24adbda802';

/**
 * Status for the order-basket payment method banner.
 * Does not control whether orders can be saved — that is enforced by the
 * ethiopiaemrcore backend (VisitPaymentMethodRequiredOrderValidator).
 */
export function useRequireVisitPaymentMethod(patientUuid: string) {
  const { showOrderBasketPaymentMethodBanner, billingVisitAttributeTypes } = useConfig<ClinicalWorkflowConfig>();
  const { activeVisit, isLoading } = useVisit(patientUuid || null);

  const paymentMethodAttributeTypeUuid =
    billingVisitAttributeTypes?.paymentMethod ?? DEFAULT_PAYMENT_METHOD_ATTRIBUTE_TYPE_UUID;
  const hasPaymentMethod = Boolean(getVisitPaymentModeUuid(activeVisit, paymentMethodAttributeTypeUuid));

  return {
    hasPaymentMethod,
    shouldShowBanner:
      Boolean(showOrderBasketPaymentMethodBanner && activeVisit?.uuid) && !isLoading && !hasPaymentMethod,
  };
}
