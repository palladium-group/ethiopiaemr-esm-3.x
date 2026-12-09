import type { Visit } from '@openmrs/esm-framework';

export function getVisitPaymentModeUuid(
  visit: Visit | null | undefined,
  paymentMethodAttributeTypeUuid: string,
): string | null {
  const attribute = visit?.attributes?.find(
    (candidate) => candidate.attributeType?.uuid === paymentMethodAttributeTypeUuid,
  );
  const value = attribute?.value as string | { uuid?: string } | undefined;

  if (!value) {
    return null;
  }

  return typeof value === 'string' ? value : value.uuid ?? null;
}
