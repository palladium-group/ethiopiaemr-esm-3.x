import { act, renderHook } from '@testing-library/react';
import { showSnackbar, useConfig, useSession } from '@openmrs/esm-framework';
import {
  createCashierBill,
  findExistingVisitConsultationBill,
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
    findExistingVisitConsultationBill: jest.fn(),
    updateVisitWithBillingInformation: jest.fn(),
    saveLastConsultationDate: jest.fn(),
  };
});

const mockedShowSnackbar = showSnackbar as jest.Mock;
const mockedUseConfig = useConfig as jest.Mock;
const mockedUseSession = useSession as jest.Mock;
const mockedCreateCashierBill = createCashierBill as jest.Mock;
const mockedFindExistingBill = findExistingVisitConsultationBill as jest.Mock;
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
  const altCbhiPrice = {
    uuid: 'test-price-cbhi-002',
    name: 'CBHI Specialist Tariff',
    price: 80,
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
    activeVisit: {
      uuid: 'test-visit-001',
      startDatetime: '2026-07-01T08:00:00.000+0300',
      attributes: [],
    },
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
    sessionStorage.clear();
    mockedFindExistingBill.mockResolvedValue(null);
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

  it('preserves pending bill across workspace reopen and completes without duplicating the bill', async () => {
    mockedCreateCashierBill.mockResolvedValue({ status: 201, data: { uuid: 'test-bill-001' } });
    mockedUpdateVisit
      .mockRejectedValueOnce({ responseBody: { error: { message: 'Visit lock timeout' } } })
      .mockResolvedValueOnce({ status: 200 });

    const firstParams = createParams();
    const firstRender = renderHook(() => useBillingFormSubmission(firstParams));

    // Attempt 1: bill succeeds, visit update fails
    await act(async () => {
      await firstRender.result.current.handleSubmit(baseFormData);
    });

    expect(mockedCreateCashierBill).toHaveBeenCalledTimes(1);
    expect(firstRender.result.current.pendingBill).toEqual(
      expect.objectContaining({
        visitUuid: 'test-visit-001',
        billUuid: 'test-bill-001',
        serviceUuid: 'test-svc-001',
        priceUuid: 'test-price-cbhi-001',
      }),
    );
    expect(firstParams.closeWorkspaceWithSavedChanges).not.toHaveBeenCalled();

    // Simulate closing and reopening the workspace (new hook mount)
    firstRender.unmount();

    const reopenParams = createParams();
    const reopenedRender = renderHook(() => useBillingFormSubmission(reopenParams));
    expect(reopenedRender.result.current.pendingBill).toEqual(
      expect.objectContaining({ billUuid: 'test-bill-001', serviceUuid: 'test-svc-001' }),
    );

    await act(async () => {
      await reopenedRender.result.current.handleSubmit(baseFormData);
    });

    // No second bill POST on reopened retry
    expect(mockedCreateCashierBill).toHaveBeenCalledTimes(1);
    expect(mockedUpdateVisit).toHaveBeenCalledTimes(2);
    expect(mockedSaveConsultationDate).toHaveBeenCalledTimes(1);
    expect(reopenParams.mutateVisit).toHaveBeenCalledTimes(1);
    expect(reopenParams.closeWorkspaceWithSavedChanges).toHaveBeenCalledTimes(1);
    expect(reopenedRender.result.current.pendingBill).toBeNull();
  });

  it('blocks changing the selected service or tariff while a partial billing operation is unresolved', async () => {
    mockedCreateCashierBill.mockResolvedValue({ status: 201, data: { uuid: 'test-bill-002' } });
    mockedUpdateVisit.mockRejectedValueOnce({ responseBody: { error: { message: 'Visit update failed' } } });

    const params = createParams();
    const { result } = renderHook(() => useBillingFormSubmission(params));

    await act(async () => {
      await result.current.handleSubmit(baseFormData);
    });
    expect(mockedCreateCashierBill).toHaveBeenCalledTimes(1);

    // Attempt to submit with a different service/tariff after partial save
    const changedTariffData: BillingFormData = {
      ...baseFormData,
      billableItem: {
        id: 'test-svc-002',
        text: 'Specialist Consultation - 80',
        service: { uuid: 'test-svc-002', servicePrices: [altCbhiPrice] },
        price: altCbhiPrice,
      },
    };

    await act(async () => {
      await result.current.handleSubmit(changedTariffData);
    });

    expect(mockedCreateCashierBill).toHaveBeenCalledTimes(1);
    expect(mockedUpdateVisit).toHaveBeenCalledTimes(1);
    expect(mockedShowSnackbar).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'warning',
        title: 'Unresolved Billing Operation',
      }),
    );
  });

  it('reuses server-created bill on retry when the initial POST response was lost', async () => {
    // Attempt 1: no bill exists yet; server creates bill but client loses POST response
    mockedFindExistingBill.mockResolvedValueOnce(null).mockResolvedValueOnce({ uuid: 'test-bill-lost-response' });
    mockedCreateCashierBill.mockRejectedValueOnce(new Error('Network connection lost'));
    mockedUpdateVisit.mockResolvedValueOnce({ status: 200 });

    const params = createParams();
    const { result } = renderHook(() => useBillingFormSubmission(params));

    await act(async () => {
      await result.current.handleSubmit(baseFormData);
    });

    expect(mockedCreateCashierBill).toHaveBeenCalledTimes(1);
    expect(mockedUpdateVisit).not.toHaveBeenCalled();

    // Attempt 2: server lookup detects the bill created on Attempt 1 and skips creating a duplicate
    await act(async () => {
      await result.current.handleSubmit(baseFormData);
    });

    expect(mockedFindExistingBill).toHaveBeenCalledTimes(2);
    expect(mockedCreateCashierBill).toHaveBeenCalledTimes(1);
    expect(mockedUpdateVisit).toHaveBeenCalledTimes(1);
    expect(mockedSaveConsultationDate).toHaveBeenCalledTimes(1);
    expect(params.closeWorkspaceWithSavedChanges).toHaveBeenCalledTimes(1);
  });
});
