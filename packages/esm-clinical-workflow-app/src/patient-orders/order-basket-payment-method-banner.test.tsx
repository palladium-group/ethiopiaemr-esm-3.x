import React from 'react';
import { render, screen } from '@testing-library/react';
import { useConfig, useVisit } from '@openmrs/esm-framework';
import OrderBasketPaymentMethodBanner from './order-basket-payment-method-banner.extension';

const mockUseConfig = jest.mocked(useConfig);
const mockUseVisit = jest.mocked(useVisit);

const paymentMethodAttributeTypeUuid = 'e6cb0c3b-04b0-4117-9bc6-ce24adbda802';
const patient = { id: 'patient-uuid' } as any;

function mockVisit(activeVisit: any, isLoading = false) {
  mockUseVisit.mockReturnValue({ activeVisit, isLoading } as any);
}

describe('OrderBasketPaymentMethodBanner', () => {
  beforeEach(() => {
    mockUseConfig.mockReturnValue({
      showOrderBasketPaymentMethodBanner: true,
      billingVisitAttributeTypes: { paymentMethod: paymentMethodAttributeTypeUuid },
    } as any);
  });

  it('shows the banner when the active visit has no payment method', () => {
    mockVisit({ uuid: 'visit-uuid', attributes: [] });

    render(<OrderBasketPaymentMethodBanner patient={patient} />);

    expect(screen.getByText('Payment method required')).toBeInTheDocument();
    expect(screen.getByText(/Send the patient to MRU/)).toBeInTheDocument();
  });

  it('hides the banner when the active visit has a payment method', () => {
    mockVisit({
      uuid: 'visit-uuid',
      attributes: [{ attributeType: { uuid: paymentMethodAttributeTypeUuid }, value: 'cbhi-payment-mode-uuid' }],
    });

    render(<OrderBasketPaymentMethodBanner patient={patient} />);

    expect(screen.queryByText('Payment method required')).not.toBeInTheDocument();
  });

  it('hides the banner when there is no active visit', () => {
    mockVisit(null);

    render(<OrderBasketPaymentMethodBanner patient={patient} />);

    expect(screen.queryByText('Payment method required')).not.toBeInTheDocument();
  });

  it('hides the banner while the visit is loading', () => {
    mockVisit({ uuid: 'visit-uuid', attributes: [] }, true);

    render(<OrderBasketPaymentMethodBanner patient={patient} />);

    expect(screen.queryByText('Payment method required')).not.toBeInTheDocument();
  });

  it('hides the banner when disabled in config', () => {
    mockUseConfig.mockReturnValue({
      showOrderBasketPaymentMethodBanner: false,
      billingVisitAttributeTypes: { paymentMethod: paymentMethodAttributeTypeUuid },
    } as any);
    mockVisit({ uuid: 'visit-uuid', attributes: [] });

    render(<OrderBasketPaymentMethodBanner patient={patient} />);

    expect(screen.queryByText('Payment method required')).not.toBeInTheDocument();
  });
});
