import { openmrsFetch, restBaseUrl } from '@openmrs/esm-framework';
import { z } from 'zod';
import dayjs from 'dayjs';
// Create the billing form schema factory with conditional validation based on skip logic
import type { TFunction } from 'i18next';
import {
  isCbhiPaymentMode,
  isShiPaymentMode,
  isInsurancePaymentMode,
  isCreditCompanyPaymentMode,
  INSURANCE_ATTRIBUTE_UUIDS,
  CBHI_ATTRIBUTE_UUIDS,
  SHI_ATTRIBUTE_UUIDS,
  CREDIT_COMPANY_ATTRIBUTE_UUIDS,
  hasAttributeValue,
} from './billing-constants';

export type PendingBillingOperation = {
  visitUuid: string;
  billUuid?: string;
  billingTypeUuid: string;
  serviceUuid: string;
  priceUuid: string;
};

const PENDING_BILLING_STORAGE_PREFIX = 'ethiopiaemr:pendingBilling:';

export const loadPendingBillingOperation = (visitUuid?: string): PendingBillingOperation | null => {
  if (!visitUuid || typeof sessionStorage === 'undefined') {
    return null;
  }
  try {
    const raw = sessionStorage.getItem(`${PENDING_BILLING_STORAGE_PREFIX}${visitUuid}`);
    return raw ? (JSON.parse(raw) as PendingBillingOperation) : null;
  } catch {
    return null;
  }
};

export const savePendingBillingOperation = (op: PendingBillingOperation | null, visitUuid?: string) => {
  const keyUuid = op?.visitUuid ?? visitUuid;
  if (!keyUuid || typeof sessionStorage === 'undefined') {
    return;
  }
  try {
    if (op) {
      sessionStorage.setItem(`${PENDING_BILLING_STORAGE_PREFIX}${keyUuid}`, JSON.stringify(op));
    } else {
      sessionStorage.removeItem(`${PENDING_BILLING_STORAGE_PREFIX}${keyUuid}`);
    }
  } catch {
    // Ignore storage unavailability; server-side bill lookup remains authoritative
  }
};

const extractBillableServiceUuid = (billableService: unknown): string | null => {
  if (typeof billableService === 'string') {
    return billableService.split(':')[0]?.trim() || null;
  }
  if (billableService && typeof billableService === 'object' && 'uuid' in billableService) {
    return String((billableService as { uuid?: unknown }).uuid ?? '').trim() || null;
  }
  return null;
};

/**
 * Checks the server for an existing non-voided, non-cancelled bill for the patient and service
 * created during the active visit so retries or lost POST responses never create duplicate bills.
 */
export const findExistingVisitConsultationBill = async (
  patientUuid: string,
  serviceUuid: string,
  visitStartDatetime?: string,
): Promise<{ uuid: string } | null> => {
  const response = await openmrsFetch(
    `${restBaseUrl}/cashier/bill?v=custom:(uuid,status,voided,dateCreated,lineItems)&patientUuid=${patientUuid}`,
  );
  const bills =
    (response?.data?.results as Array<{
      uuid: string;
      status?: string;
      voided?: boolean;
      dateCreated?: string;
      lineItems?: Array<{ voided?: boolean; billableService?: unknown }>;
    }>) ?? [];

  const visitStartMs = visitStartDatetime ? dayjs(visitStartDatetime).valueOf() - 60_000 : null;

  return (
    bills.find((bill) => {
      if (bill.voided || bill.status === 'CANCELLED') {
        return false;
      }
      if (visitStartMs !== null && bill.dateCreated && dayjs(bill.dateCreated).valueOf() < visitStartMs) {
        return false;
      }
      return (bill.lineItems ?? []).some(
        (item) => !item.voided && extractBillableServiceUuid(item.billableService) === serviceUuid,
      );
    }) ?? null
  );
};

/**
 * Creates a cashier bill for the selected billable item
 */
export const createCashierBill = async (
  billableItem: {
    id: string;
    text: string;
    service: any;
    price: any;
  },
  patientUuid: string,
  cashPointUuid: string,
  cashierUuid: string,
) => {
  const billPayload = {
    lineItems: [
      {
        billableService: billableItem.service.uuid,
        quantity: 1,
        price: billableItem.price.price,
        priceName: billableItem.price.name || 'Default',
        priceUuid: billableItem.price.uuid,
        lineItemOrder: 0,
        paymentStatus: 'PENDING',
      },
    ],
    cashPoint: cashPointUuid,
    patient: patientUuid,
    status: 'PENDING',
    payments: [],
  };

  return openmrsFetch(`${restBaseUrl}/cashier/bill`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: billPayload,
  });
};

export type ServicePriceLike = {
  uuid: string;
  name?: string;
  price: number;
  paymentMode?: { uuid?: string };
};

export const findMatchingServicePrice = <T extends ServicePriceLike>(
  service: { servicePrices?: T[] } | undefined,
  paymentModeUuid?: string,
  selectedPrice?: T,
): T | undefined => {
  if (!paymentModeUuid) {
    return undefined;
  }
  return (
    service?.servicePrices?.find((price) => price.paymentMode?.uuid === paymentModeUuid) ??
    (selectedPrice?.paymentMode?.uuid === paymentModeUuid ? selectedPrice : undefined)
  );
};

export const createBillingFormSchema = (
  t: TFunction,
  billingTypes?: Array<{ uuid: string; name?: string; attributeTypes?: Array<{ uuid: string; required?: boolean }> }>,
  isEditMode = false,
  hasValidCard = false,
  isCbhiManualEntryEnabled = false,
) => {
  return z
    .object({
      billingTypeUuid: z.string().optional(),
      attributes: z.record(z.string(), z.any()).optional(),
      cbhiEligibilityStatus: z.string().nullable().optional(),
      cbhiMemberSuspended: z.boolean().nullable().optional(),
      billableItem: z
        .object({
          id: z.string(),
          text: z.string(),
          service: z.any(),
          price: z.any(),
        })
        .nullable()
        .optional(),
      cashPointUuid: z.string().optional(),
    })
    .superRefine((data, ctx) => {
      // Billing type is required on submit
      if (!data.billingTypeUuid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t('billingTypeRequired', 'Billing type is required'),
          path: ['billingTypeUuid'],
        });
        return;
      }

      // Billable service is required when creating billing information (not in edit mode and card is not valid)
      if (!isEditMode && !hasValidCard && !data.billableItem) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t('billableServiceRequired', 'Billable service is required'),
          path: ['billableItem'],
        });
      }

      const selectedBillingType = billingTypes?.find((bt) => bt.uuid === data.billingTypeUuid);

      // Validate required attributes for each payment mode
      if (data.billingTypeUuid) {
        if (isInsurancePaymentMode(data.billingTypeUuid, selectedBillingType?.name)) {
          const insuranceId = data.attributes?.[INSURANCE_ATTRIBUTE_UUIDS.insuranceId] ?? data.attributes?.insuranceId;
          if (!hasAttributeValue(insuranceId)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('insuranceIdRequired', 'Insurance ID is required'),
              path: ['attributes', INSURANCE_ATTRIBUTE_UUIDS.insuranceId],
            });
          }

          const expiryDate =
            data.attributes?.[INSURANCE_ATTRIBUTE_UUIDS.insuranceExpiryDate] ?? data.attributes?.insuranceExpiryDate;
          if (!hasAttributeValue(expiryDate)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('insuranceExpiryDateRequired', 'Insurance Expiry Date is required'),
              path: ['attributes', INSURANCE_ATTRIBUTE_UUIDS.insuranceExpiryDate],
            });
          }

          const accidentDate =
            data.attributes?.[INSURANCE_ATTRIBUTE_UUIDS.accidentDate] ?? data.attributes?.accidentDate;
          if (!hasAttributeValue(accidentDate)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('accidentDateRequired', 'Date of the accident is required'),
              path: ['attributes', INSURANCE_ATTRIBUTE_UUIDS.accidentDate],
            });
          }
        } else if (isCbhiPaymentMode(data.billingTypeUuid, selectedBillingType?.name)) {
          const cbhiId = data.attributes?.[CBHI_ATTRIBUTE_UUIDS.cbhiId] ?? data.attributes?.cbhiId;
          if (!hasAttributeValue(cbhiId)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('cbhiIdRequired', 'CBHI ID is required'),
              path: ['attributes', CBHI_ATTRIBUTE_UUIDS.cbhiId],
            });
          }

          if (isCbhiManualEntryEnabled) {
            const expiryDate =
              data.attributes?.[CBHI_ATTRIBUTE_UUIDS.cbhiExpiryDate] ??
              data.attributes?.cbhiExpiryDate ??
              data.attributes?.expiryDate;
            if (!hasAttributeValue(expiryDate)) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: t('cbhiExpiryDateRequired', 'CBHI Expiry Date is required'),
                path: ['attributes', CBHI_ATTRIBUTE_UUIDS.cbhiExpiryDate],
              });
            }
          } else {
            const hasExplicitEligibilityState =
              data.cbhiEligibilityStatus !== undefined || data.cbhiMemberSuspended !== undefined;
            if (!isEditMode || hasExplicitEligibilityState) {
              const normalizedStatus = data.cbhiEligibilityStatus?.trim().toUpperCase();
              if (data.cbhiMemberSuspended === true) {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: t(
                    'cbhiMemberSuspendedError',
                    'Selected CBHI member is suspended and cannot be billed under CBHI',
                  ),
                  path: ['cbhiEligibilityStatus'],
                });
              } else if (normalizedStatus !== 'ACTIVE') {
                ctx.addIssue({
                  code: z.ZodIssueCode.custom,
                  message: normalizedStatus
                    ? t(
                        'cbhiMemberInactiveError',
                        'Selected CBHI member is not active (status: {{status}}) and cannot be billed under CBHI',
                        { status: data.cbhiEligibilityStatus?.trim() },
                      )
                    : t(
                        'cbhiMemberUnverifiedError',
                        'Selected CBHI member eligibility could not be verified (ACTIVE status is required)',
                      ),
                  path: ['cbhiEligibilityStatus'],
                });
              }
            }
          }
        } else if (isShiPaymentMode(data.billingTypeUuid, selectedBillingType?.name)) {
          const shiId = data.attributes?.[SHI_ATTRIBUTE_UUIDS.shiId] ?? data.attributes?.shiId;
          if (!hasAttributeValue(shiId)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('shiIdRequired', 'SHI ID is required'),
              path: ['attributes', SHI_ATTRIBUTE_UUIDS.shiId],
            });
          }

          const expiryDate = data.attributes?.[SHI_ATTRIBUTE_UUIDS.shiExpiryDate] ?? data.attributes?.shiExpiryDate;
          if (!hasAttributeValue(expiryDate)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('shiExpiryDateRequired', 'SHI Expiry Date is required'),
              path: ['attributes', SHI_ATTRIBUTE_UUIDS.shiExpiryDate],
            });
          }
        } else if (isCreditCompanyPaymentMode(data.billingTypeUuid, selectedBillingType?.name)) {
          const creditCompany =
            data.attributes?.[CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompany] ?? data.attributes?.creditCompany;
          if (!hasAttributeValue(creditCompany)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: t('creditCompanyRequired', 'Credit company is required'),
              path: ['attributes', CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompany],
            });
          }
        }
      }

      // Validate billable item has a tariff matching the selected payment mode
      if (data.billableItem && data.billingTypeUuid) {
        if (!findMatchingServicePrice(data.billableItem.service, data.billingTypeUuid, data.billableItem.price)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: t(
              'billableServiceTariffMismatch',
              'No configured price exists for the selected service under this payment method.',
            ),
            path: ['billableItem'],
          });
        }
      }

      // Validate cash point is required if billable item is selected
      if (data.billableItem && !data.cashPointUuid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: t(
            'cashPointRequired',
            'No active cash point is available. Please configure a cash point before creating a bill.',
          ),
          path: ['cashPointUuid'],
        });
      }
    });
};

export type BillingFormData = z.infer<ReturnType<typeof createBillingFormSchema>>;

export const collectFormErrorMessages = (errors: Record<string, unknown> | undefined): string[] => {
  const walk = (node: unknown): string[] => {
    if (!node || typeof node !== 'object') {
      return [];
    }
    const { message, ref: _ref, type: _type, ...rest } = node as Record<string, unknown>;
    const own = typeof message === 'string' && message.trim() ? [message.trim()] : [];
    return [...own, ...Object.values(rest).flatMap(walk)];
  };
  return Array.from(new Set(walk(errors)));
};

export const CBHI_VISIT_ATTRIBUTE_FIELDS = [
  'id',
  'fullName',
  'accountNo',
  'membershipType',
  'cbhiId',
  'insuredId',
] as const;

export type CbhiVisitAttributeField = (typeof CBHI_VISIT_ATTRIBUTE_FIELDS)[number];

export type BillingVisitAttributeTypesMap = {
  paymentMethod: string;
  creditType?: string;
  creditTypeDetails?: string;
  paymentAttributesSummary?: string;
  cbhi?: Partial<Record<string, string>>;
  insurance?: Partial<Record<string, string>>;
  shi?: Partial<Record<string, string>>;
  creditCompany?: string;
  creditCompanyRegion?: string;
  creditCompanyZone?: string;
  creditCompanyWoreda?: string;
};

const FIELD_ALIAS_TO_DEFAULT_UUID: Record<string, string> = {
  ...INSURANCE_ATTRIBUTE_UUIDS,
  ...CBHI_ATTRIBUTE_UUIDS,
  expiryDate: CBHI_ATTRIBUTE_UUIDS.cbhiExpiryDate,
  ...SHI_ATTRIBUTE_UUIDS,
  ...CREDIT_COMPANY_ATTRIBUTE_UUIDS,
};

export const createBillingInformationVisitAttribute = (
  billingFormData: BillingFormData,
  visitAttributeTypeUuidsMap: BillingVisitAttributeTypesMap,
) => {
  const { billingTypeUuid, attributes } = billingFormData;

  const visitAttributePayload: Array<{ attributeType: { uuid: string } | string; value: string }> = [];

  // Add billing method
  if (billingTypeUuid && visitAttributeTypeUuidsMap.paymentMethod) {
    visitAttributePayload.push({
      attributeType: visitAttributeTypeUuidsMap.paymentMethod,
      value: billingTypeUuid,
    });
  }

  // Each field is saved as a separate attribute now
  if (attributes) {
    const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    const addedAttributeUuids = new Set<string>();

    Object.entries(attributes).forEach(([key, value]) => {
      if (!hasAttributeValue(value)) {
        return;
      }

      let targetAttrUuid: string | undefined;
      if (isUuid(key)) {
        targetAttrUuid = key;
      } else {
        // Check config map overrides first, then fallback to default constants
        const cbhiMap = visitAttributeTypeUuidsMap.cbhi as Record<string, string> | undefined;
        const insMap = visitAttributeTypeUuidsMap.insurance as Record<string, string> | undefined;
        const shiMap = visitAttributeTypeUuidsMap.shi as Record<string, string> | undefined;

        const topLevelAttr = visitAttributeTypeUuidsMap[key as keyof BillingVisitAttributeTypesMap];

        targetAttrUuid =
          (key === 'expiryDate' ? cbhiMap?.cbhiExpiryDate || cbhiMap?.expiryDate : cbhiMap?.[key]) ??
          (key === 'cbhiExpiryDate' ? cbhiMap?.cbhiExpiryDate || cbhiMap?.expiryDate : undefined) ??
          insMap?.[key] ??
          shiMap?.[key] ??
          (key.startsWith('creditCompany') && typeof topLevelAttr === 'string' ? topLevelAttr : undefined) ??
          FIELD_ALIAS_TO_DEFAULT_UUID[key];
      }

      if (targetAttrUuid && !addedAttributeUuids.has(targetAttrUuid)) {
        addedAttributeUuids.add(targetAttrUuid);
        visitAttributePayload.push({
          attributeType: targetAttrUuid,
          value: String(value),
        });
      }
    });
  }

  return visitAttributePayload;
};

/**
 * Updates a single visit attribute using the update endpoint
 */
export const updateVisitAttribute = (visitUuid: string, attributeUuid: string, value: string) => {
  return openmrsFetch(`${restBaseUrl}/visit/${visitUuid}/attribute/${attributeUuid}`, {
    method: 'POST',
    headers: {
      'Content-type': 'application/json',
    },
    body: {
      value: value,
    },
  });
};

export type VisitAttribute = {
  uuid: string;
  attributeType: {
    uuid: string;
  };
  value: string;
};

type VisitAttributePayloadItem = {
  attributeType: { uuid: string } | string;
  value: string;
};

/**
 * Creates or updates visit attributes with billing information in a single request.
 * Existing attributes are referenced by uuid; new ones are created via attributeType.
 */
export const updateVisitWithBillingInformation = async (
  visitAttributePayload: VisitAttributePayloadItem[],
  visitUuid: string,
  existingVisitAttributes?: VisitAttribute[],
) => {
  if (!visitUuid) {
    throw new Error('Visit UUID is required');
  }

  const attributes = visitAttributePayload.map((payload) => {
    const attributeTypeUuid =
      typeof payload.attributeType === 'string' ? payload.attributeType : payload.attributeType.uuid;

    const existingAttribute = existingVisitAttributes?.find((attr) => attr.attributeType.uuid === attributeTypeUuid);

    if (existingAttribute) {
      return {
        uuid: existingAttribute.uuid,
        value: payload.value,
      };
    }

    return {
      attributeType: attributeTypeUuid,
      value: payload.value,
    };
  });

  return openmrsFetch(`${restBaseUrl}/visit/${visitUuid}`, {
    method: 'POST',
    headers: {
      'Content-type': 'application/json',
    },
    body: {
      attributes,
    },
  });
};

/**
 * Saves or updates the patient's lastConsultationDate person attribute with today's date.
 */
export const saveLastConsultationDate = async (patientUuid: string, attributeTypeUuid: string, dateStr?: string) => {
  if (!patientUuid || !attributeTypeUuid) {
    return;
  }
  const dateValue = dateStr || dayjs().format('YYYY-MM-DD');

  // Check if person attribute already exists
  const response = await openmrsFetch(
    `${restBaseUrl}/person/${patientUuid}/attribute?v=custom:(uuid,value,attributeType:(uuid))`,
  );
  const existingAttrs =
    (response?.data?.results as Array<{ uuid: string; value: string; attributeType?: { uuid: string } }> | undefined) ??
    [];
  const existingAttr = existingAttrs.find((attr) => attr.attributeType?.uuid === attributeTypeUuid);

  if (existingAttr?.uuid) {
    return openmrsFetch(`${restBaseUrl}/person/${patientUuid}/attribute/${existingAttr.uuid}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ value: dateValue }),
    });
  } else {
    return openmrsFetch(`${restBaseUrl}/person/${patientUuid}/attribute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        attributeType: attributeTypeUuid,
        value: dateValue,
      }),
    });
  }
};
