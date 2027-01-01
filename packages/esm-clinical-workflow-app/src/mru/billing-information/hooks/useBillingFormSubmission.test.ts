import { act, renderHook } from '@testing-library/react';
import { showSnackbar, useConfig, useSession } from '@openmrs/esm-framework';
import {
  createCashierBill,
  saveLastConsultationDate,
  updateVisitWithBillingInformation,
  type BillingFormData,
} from '../billing-information.resource';
import { PAYMENT_MODE_UUIDS } from '../billing-constants';
import { useBillingFormSubmission } from './useBillingFormSubmission';

jest.mock('@openmrs/esm-framework', () => ({
  showSnackbar: jest.fn(),
  useConfig: jest.fn(),
  useSession: jest.fn(),
}));

jest.mock('../billing-information.resource', () => {
  const actual = jest.requireActual('../billing-information.resource');
  return {
    ...actual,
    createCashierBill: jest.fn(),
    updateVisitWithBillingInformation: jest.fn(),
    saveLastConsultationDate: jest.fn(),
  };
});

const mockedShowSnackbar = showSnackbar as jest.Mock;
const mockedUseConfig = useConfig as jest.Mock;
const mockedUseSession = useSession as jest.Mock;
const mockedCreateCashierBill = createCashierBill as jest.Mock;
const mockedUpdateVisit = updateVisitWithBillingInformation as jest.Mock;
const mockedSaveConsultationDate = saveLastConsultationDate as jest.Mock;

describe('useBillingFormSubmission', () => {
  const t = ((key: string, defaultValue?: string, opts?: Record<string, unknown>) => {
    let text = defaultValue || key;
    if (opts) {
      Object.entries(opts).forEach(([k, v]) => {
        text = text.replace(`{{${k}}}`, String(v));
      });
    }
    return text;
  }) as any;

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

  const baseFormData: BillingFormData = {
    billingTypeUuid: PAYMENT_MODE_UUIDS.CBHI,
    attributes: { cbhiId: 'TEST-CBHI-0001' },
    cbhiEligibilityStatus: 'ACTIVE',
    cbhiMemberSuspended: false,
    billableItem: {
      id: 'test-svc-001',
      text: 'Test Consultation - 50',
      service: { uuid: 'test-svc-001', servicePrices: [cbhiPrice] },
      price: cbhiPrice,
    },
    cashPointUuid: 'test-cp-001',
  };

  const createParams = () => ({
    activeVisit: { uuid: 'test-visit-001', attributes: [] },
    billingVisitAttributeTypes: {
      paymentMethod: 'test-pm-attr',
      cbhi: { cbhiId: 'test-cbhi-id-attr' },
    } as any,
    billingTypes: [{ uuid: PAYMENT_MODE_UUIDS.CBHI, name: 'CBHI' }],
    mutateVisit: jest.fn(),
    closeWorkspaceWithSavedChanges: jest.fn(),
    t,
    patientUuid: 'test-patient-001',
    isEditMode: false,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseConfig.mockReturnValue({
      cardValidity: { lastConsultationDateAttributeTypeUuid: 'test-consult-date-attr' },
    });
    mockedUseSession.mockReturnValue({
      currentProvider: { uuid: 'test-provider-001' },
    });
  });

  it('blocks billing without updating visit, renewing card validity, or closing workspace when provider is missing', async () => {
    mockedUseSession.mockReturnValue({ currentProvider: null });
    const params = createParams();

    const { result } = renderHook(() => useBillingFormSubmission(params));
    await act(async () => {
      await result.current.handleSubmit(baseFormData);
    });

    expect(mockedCreateCashierBill).not.toHaveBeenCalled();
    expect(mockedUpdateVisit).not.toHaveBeenCalled();
    expect(mockedSaveConsultationDate).not.toHaveBeenCalled();
    expect(params.closeWorkspaceWithSavedChanges).not.toHaveBeenCalled();
    expect(mockedShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'warning',
        title: 'Bill Not Created',
      }),
    );
  });

  it('does not fall back to another payment mode tariff when CBHI price is missing', async () => {
    const params = createParams();
    const cashOnlyData: BillingFormData = {
      ...baseFormData,
      billableItem: {
        id: 'test-svc-002',
        text: 'Test Consultation - 100',
        service: { uuid: 'test-svc-002', servicePrices: [cashPrice] },
        price: cashPrice,
      },
    };

    const { result } = renderHook(() => useBillingFormSubmission(params));
    await act(async () => {
      await result.current.handleSubmit(cashOnlyData);
    });

    expect(mockedCreateCashierBill).not.toHaveBeenCalled();
    expect(mockedUpdateVisit).not.toHaveBeenCalled();
    expect(mockedSaveConsultationDate).not.toHaveBeenCalled();
    expect(params.closeWorkspaceWithSavedChanges).not.toHaveBeenCalled();
  });

  it('keeps workspace open and skips visit/card updates when bill POST fails', async () => {
    mockedCreateCashierBill.mockRejectedValueOnce({
      responseBody: { error: { message: 'Cashier service unavailable' } },
    });
    const params = createParams();

    const { result } = renderHook(() => useBillingFormSubmission(params));
    await act(async () => {
      await result.current.handleSubmit(baseFormData);
    });

    expect(mockedCreateCashierBill).toHaveBeenCalledTimes(1);
    expect(mockedUpdateVisit).not.toHaveBeenCalled();
    expect(mockedSaveConsultationDate).not.toHaveBeenCalled();
    expect(params.closeWorkspaceWithSavedChanges).not.toHaveBeenCalled();
    expect(mockedShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        title: 'Error Creating Bill',
        subtitle: expect.stringContaining('Cashier service unavailable'),
      }),
    );
  });

  it('distinguishes partial success when visit update fails after bill POST and retries without duplicating the bill', async () => {
    mockedCreateCashierBill.mockResolvedValue({ status: 201 });
    mockedUpdateVisit
      .mockRejectedValueOnce({ responseBody: { error: { message: 'Visit lock timeout' } } })
      .mockResolvedValueOnce({ status: 200 });
    const params = createParams();

    const { result } = renderHook(() => useBillingFormSubmission(params));

    // First attempt: bill succeeds, visit update fails
    await act(async () => {
      await result.current.handleSubmit(baseFormData);
    });

    expect(mockedCreateCashierBill).toHaveBeenCalledTimes(1);
    expect(mockedUpdateVisit).toHaveBeenCalledTimes(1);
    expect(mockedSaveConsultationDate).not.toHaveBeenCalled();
    expect(params.closeWorkspaceWithSavedChanges).not.toHaveBeenCalled();
    expect(mockedShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        title: 'Bill Created, Visit Update Failed',
        subtitle: expect.stringContaining('Visit lock timeout'),
      }),
    );

    // Retry: bill is NOT duplicated, visit update succeeds, card validity updated, workspace closes
    await act(async () => {
      await result.current.handleSubmit(baseFormData);
    });

    expect(mockedCreateCashierBill).toHaveBeenCalledTimes(1);
    expect(mockedUpdateVisit).toHaveBeenCalledTimes(2);
    expect(mockedSaveConsultationDate).toHaveBeenCalledTimes(1);
    expect(params.mutateVisit).toHaveBeenCalledTimes(1);
    expect(params.closeWorkspaceWithSavedChanges).toHaveBeenCalledTimes(1);
  });
});
