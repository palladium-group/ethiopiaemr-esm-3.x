import { openmrsFetch } from '@openmrs/esm-framework';
import {
  collectFormErrorMessages,
  createBillingFormSchema,
  createBillingInformationVisitAttribute,
  findExistingVisitConsultationBill,
  type BillingVisitAttributeTypesMap,
  type BillingFormData,
} from './billing-information.resource';
import {
  INSURANCE_ATTRIBUTE_UUIDS,
  SHI_ATTRIBUTE_UUIDS,
  CREDIT_COMPANY_ATTRIBUTE_UUIDS,
  CBHI_ATTRIBUTE_UUIDS,
  PAYMENT_MODE_UUIDS,
} from './billing-constants';

jest.mock('@openmrs/esm-framework', () => ({
  openmrsFetch: jest.fn(),
  restBaseUrl: '/ws/rest/v1',
}));

const mockedOpenmrsFetch = openmrsFetch as jest.Mock;

describe('createBillingInformationVisitAttribute', () => {
  const visitAttributeTypesMap: BillingVisitAttributeTypesMap = {
    paymentMethod: 'pm-uuid-1',
    cbhi: {
      id: 'cbhi-attr-id',
      fullName: 'cbhi-attr-fullname',
      accountNo: 'cbhi-attr-accountno',
      membershipType: 'cbhi-attr-membershiptype',
      cbhiId: 'cbhi-attr-cbhiid',
      insuredId: 'cbhi-attr-insuredid',
      cbhiExpiryDate: 'cbhi-attr-expirydate',
    },
    insurance: {
      insuranceId: 'ins-attr-id',
      insuranceExpiryDate: 'ins-attr-expiry',
    },
    shi: {
      shiId: 'shi-attr-id',
      shiExpiryDate: 'shi-attr-expiry',
    },
    creditCompany: 'credit-company-attr-uuid',
  };

  it('persists only cbhiId and expiryDate as separate attributes when manual entry values are provided', () => {
    const formData: BillingFormData = {
      billingTypeUuid: 'payment-mode-cbhi-uuid',
      attributes: {
        cbhiId: 'CBHI-12345',
        expiryDate: '2026-12-31',
      },
    };

    const payload = createBillingInformationVisitAttribute(formData, visitAttributeTypesMap);

    // 1. paymentMethod
    expect(payload).toContainEqual({
      attributeType: 'pm-uuid-1',
      value: 'payment-mode-cbhi-uuid',
    });

    // 2. cbhiId attribute
    expect(payload).toContainEqual({
      attributeType: 'cbhi-attr-cbhiid',
      value: 'CBHI-12345',
    });

    // 3. expiryDate saved as separate attribute
    expect(payload).toContainEqual({
      attributeType: 'cbhi-attr-expirydate',
      value: '2026-12-31',
    });

    // Should NOT contain other unselected CBHI attributes
    expect(payload.find((item) => item.attributeType === 'cbhi-attr-fullname')).toBeUndefined();
    expect(payload.find((item) => item.attributeType === 'cbhi-attr-accountno')).toBeUndefined();
    expect(payload.find((item) => item.attributeType === 'cbhi-attr-membershiptype')).toBeUndefined();
    expect(payload.find((item) => item.attributeType === 'cbhi-attr-insuredid')).toBeUndefined();
  });

  it('persists full CBHI member attributes as separate attributes when online search values are provided', () => {
    const formData: BillingFormData = {
      billingTypeUuid: 'payment-mode-cbhi-uuid',
      attributes: {
        id: 'member-id-1',
        fullName: 'Abebe Bikila',
        accountNo: 'ACC-001',
        membershipType: 'MAIN',
        cbhiId: 'CBHI-999',
        insuredId: 'member-id-1',
      },
    };

    const payload = createBillingInformationVisitAttribute(formData, visitAttributeTypesMap);

    expect(payload).toContainEqual({ attributeType: 'pm-uuid-1', value: 'payment-mode-cbhi-uuid' });
    expect(payload).toContainEqual({ attributeType: 'cbhi-attr-id', value: 'member-id-1' });
    expect(payload).toContainEqual({ attributeType: 'cbhi-attr-fullname', value: 'Abebe Bikila' });
    expect(payload).toContainEqual({ attributeType: 'cbhi-attr-accountno', value: 'ACC-001' });
    expect(payload).toContainEqual({ attributeType: 'cbhi-attr-membershiptype', value: 'MAIN' });
    expect(payload).toContainEqual({ attributeType: 'cbhi-attr-cbhiid', value: 'CBHI-999' });
    expect(payload).toContainEqual({ attributeType: 'cbhi-attr-insuredid', value: 'member-id-1' });
  });

  it('persists insurance fields as separate visit attributes', () => {
    const formData: BillingFormData = {
      billingTypeUuid: 'payment-mode-insurance-uuid',
      attributes: {
        [INSURANCE_ATTRIBUTE_UUIDS.insuranceId]: 'INS-555',
        [INSURANCE_ATTRIBUTE_UUIDS.insuranceName]: 'Nyala Insurance',
        [INSURANCE_ATTRIBUTE_UUIDS.insuranceExpiryDate]: '2027-05-01',
      },
    };

    const payload = createBillingInformationVisitAttribute(formData, visitAttributeTypesMap);

    expect(payload).toContainEqual({ attributeType: 'pm-uuid-1', value: 'payment-mode-insurance-uuid' });
    expect(payload).toContainEqual({ attributeType: INSURANCE_ATTRIBUTE_UUIDS.insuranceId, value: 'INS-555' });
    expect(payload).toContainEqual({
      attributeType: INSURANCE_ATTRIBUTE_UUIDS.insuranceName,
      value: 'Nyala Insurance',
    });
    expect(payload).toContainEqual({
      attributeType: INSURANCE_ATTRIBUTE_UUIDS.insuranceExpiryDate,
      value: '2027-05-01',
    });
  });

  it('persists SHI and Credit Company (including Region, Zone, Woreda) as separate visit attributes', () => {
    const shiFormData: BillingFormData = {
      billingTypeUuid: 'payment-mode-shi-uuid',
      attributes: {
        [SHI_ATTRIBUTE_UUIDS.shiId]: 'SHI-888',
        [SHI_ATTRIBUTE_UUIDS.shiExpiryDate]: '2028-01-01',
        [SHI_ATTRIBUTE_UUIDS.shiRegion]: 'Oromia',
        [SHI_ATTRIBUTE_UUIDS.shiZone]: 'Jimma',
        [SHI_ATTRIBUTE_UUIDS.shiWoreda]: 'Kersa',
      },
    };

    const shiPayload = createBillingInformationVisitAttribute(shiFormData, visitAttributeTypesMap);
    expect(shiPayload).toContainEqual({ attributeType: SHI_ATTRIBUTE_UUIDS.shiId, value: 'SHI-888' });
    expect(shiPayload).toContainEqual({ attributeType: SHI_ATTRIBUTE_UUIDS.shiExpiryDate, value: '2028-01-01' });
    expect(shiPayload).toContainEqual({ attributeType: SHI_ATTRIBUTE_UUIDS.shiRegion, value: 'Oromia' });
    expect(shiPayload).toContainEqual({ attributeType: SHI_ATTRIBUTE_UUIDS.shiZone, value: 'Jimma' });
    expect(shiPayload).toContainEqual({ attributeType: SHI_ATTRIBUTE_UUIDS.shiWoreda, value: 'Kersa' });

    const creditCompanyFormData: BillingFormData = {
      billingTypeUuid: 'payment-mode-credit-company-uuid',
      attributes: {
        [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompany]: 'company-uuid-123',
        [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyRegion]: 'Amhara',
        [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyZone]: 'North Gondar',
        [CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyWoreda]: 'Dabat',
      },
    };

    const creditPayload = createBillingInformationVisitAttribute(creditCompanyFormData, visitAttributeTypesMap);
    expect(creditPayload).toContainEqual({
      attributeType: CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompany,
      value: 'company-uuid-123',
    });
    expect(creditPayload).toContainEqual({
      attributeType: CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyRegion,
      value: 'Amhara',
    });
    expect(creditPayload).toContainEqual({
      attributeType: CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyZone,
      value: 'North Gondar',
    });
    expect(creditPayload).toContainEqual({
      attributeType: CREDIT_COMPANY_ATTRIBUTE_UUIDS.creditCompanyWoreda,
      value: 'Dabat',
    });
  });
});

describe('createBillingFormSchema', () => {
  const t = ((key: string, defaultValue?: string) => defaultValue || key) as any;
  const billingTypes = [
    { uuid: PAYMENT_MODE_UUIDS.CBHI, name: 'CBHI' },
    { uuid: PAYMENT_MODE_UUIDS.CASH, name: 'Cash' },
  ];
  const cbhiPrice = {
    uuid: 'test-price-cbhi-001',
    name: 'CBHI Tariff',
    price: 50,
    paymentMode: { uuid: PAYMENT_MODE_UUIDS.CBHI },
  };
  const cashPrice = {
    uuid: 'test-price-cash-001',
    name: 'Cash Tariff',
    price: 100,
    paymentMode: { uuid: PAYMENT_MODE_UUIDS.CASH },
  };
  const sampleCbhiBillableItem = {
    id: 'test-svc-001',
    text: 'Test Consultation - 50',
    service: { uuid: 'test-svc-001', servicePrices: [cbhiPrice] },
    price: cbhiPrice,
  };
  const baseCbhiAttributes = {
    [CBHI_ATTRIBUTE_UUIDS.id]: 'test-member-uuid-0001',
    [CBHI_ATTRIBUTE_UUIDS.fullName]: 'Test Member One',
    [CBHI_ATTRIBUTE_UUIDS.accountNo]: 'TEST-ACC-0001',
    [CBHI_ATTRIBUTE_UUIDS.cbhiId]: 'TEST-CBHI-0001',
    [CBHI_ATTRIBUTE_UUIDS.insuredId]: 'test-member-uuid-0001',
  };

  it('allows CBHI submission without expiry date when manual entry is disabled and member is ACTIVE', () => {
    const schema = createBillingFormSchema(t, billingTypes, false, false, false);
    const result = schema.safeParse({
      billingTypeUuid: PAYMENT_MODE_UUIDS.CBHI,
      attributes: baseCbhiAttributes,
      cbhiEligibilityStatus: 'ACTIVE',
      cbhiMemberSuspended: false,
      billableItem: sampleCbhiBillableItem,
      cashPointUuid: 'test-cp-001',
    });

    expect(result.success).toBe(true);
  });

  it('rejects inactive, suspended, and unknown-status CBHI members when manual entry is disabled', () => {
    const schema = createBillingFormSchema(t, billingTypes, false, false, false);
    const cases = [
      { cbhiEligibilityStatus: 'INACTIVE', cbhiMemberSuspended: false },
      { cbhiEligibilityStatus: 'ACTIVE', cbhiMemberSuspended: true },
      { cbhiEligibilityStatus: null },
    ];

    cases.forEach((overrides) => {
      const result = schema.safeParse({
        billingTypeUuid: PAYMENT_MODE_UUIDS.CBHI,
        attributes: baseCbhiAttributes,
        billableItem: sampleCbhiBillableItem,
        cashPointUuid: 'test-cp-001',
        ...overrides,
      });
      expect(result.success).toBe(false);
    });
  });

  it('requires expiry date for CBHI when manual entry is enabled', () => {
    const schema = createBillingFormSchema(t, billingTypes, false, false, true);

    const missingExpiry = schema.safeParse({
      billingTypeUuid: PAYMENT_MODE_UUIDS.CBHI,
      attributes: {
        [CBHI_ATTRIBUTE_UUIDS.cbhiId]: 'TEST-CBHI-0001',
      },
      billableItem: sampleCbhiBillableItem,
      cashPointUuid: 'test-cp-001',
    });
    expect(missingExpiry.success).toBe(false);

    const withExpiry = schema.safeParse({
      billingTypeUuid: PAYMENT_MODE_UUIDS.CBHI,
      attributes: {
        [CBHI_ATTRIBUTE_UUIDS.cbhiId]: 'TEST-CBHI-0001',
        [CBHI_ATTRIBUTE_UUIDS.cbhiExpiryDate]: '2026-12-31',
      },
      billableItem: sampleCbhiBillableItem,
      cashPointUuid: 'test-cp-001',
    });
    expect(withExpiry.success).toBe(true);
  });

  it('rejects a billable item whose configured tariff does not match the selected payment mode', () => {
    const schema = createBillingFormSchema(t, billingTypes, false, false, false);
    const cashOnlyBillableItem = {
      id: 'test-svc-002',
      text: 'Test Consultation - 100',
      service: { uuid: 'test-svc-002', servicePrices: [cashPrice] },
      price: cashPrice,
    };

    const result = schema.safeParse({
      billingTypeUuid: PAYMENT_MODE_UUIDS.CBHI,
      attributes: baseCbhiAttributes,
      cbhiEligibilityStatus: 'ACTIVE',
      cbhiMemberSuspended: false,
      billableItem: cashOnlyBillableItem,
      cashPointUuid: 'test-cp-001',
    });

    expect(result.success).toBe(false);
  });
});

describe('collectFormErrorMessages', () => {
  it('extracts deduplicated messages from top-level and nested attribute errors', () => {
    const messages = collectFormErrorMessages({
      cashPointUuid: {
        type: 'custom',
        message: 'No active cash point is available. Please configure a cash point before creating a bill.',
      },
      attributes: {
        [CBHI_ATTRIBUTE_UUIDS.cbhiId]: {
          type: 'custom',
          message: 'CBHI ID is required',
        },
        [CBHI_ATTRIBUTE_UUIDS.cbhiExpiryDate]: {
          type: 'custom',
          message: 'CBHI Expiry Date is required',
        },
      },
    });

    expect(messages).toEqual([
      'No active cash point is available. Please configure a cash point before creating a bill.',
      'CBHI ID is required',
      'CBHI Expiry Date is required',
    ]);
  });
});

describe('findExistingVisitConsultationBill', () => {
  beforeEach(() => {
    mockedOpenmrsFetch.mockReset();
  });

  it('matches an active-visit bill for the service and ignores voided, cancelled, or older bills', async () => {
    const mkBill = (uuid: string, overrides: Record<string, unknown> = {}) => ({
      uuid,
      status: 'PENDING',
      voided: false,
      dateCreated: '2026-07-01T09:10:00.000+0300',
      lineItems: [{ voided: false, billableService: 'test-svc-001:Consultation' }],
      ...overrides,
    });

    mockedOpenmrsFetch.mockResolvedValueOnce({
      data: {
        results: [
          mkBill('old-bill', { dateCreated: '2026-06-30T10:00:00.000+0300' }),
          mkBill('voided-bill', { voided: true }),
          mkBill('cancelled-bill', { status: 'CANCELLED' }),
          mkBill('matching-bill'),
        ],
      },
    });

    const bill = await findExistingVisitConsultationBill(
      'test-patient-001',
      'test-svc-001',
      '2026-07-01T08:00:00.000+0300',
    );

    expect(bill?.uuid).toBe('matching-bill');
  });
});
