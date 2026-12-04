import React from 'react';
import { useTranslation } from 'react-i18next';
import { InlineNotification } from '@carbon/react';
import { type OrderBasketExtensionProps } from '@openmrs/esm-patient-common-lib';
import { useRequireVisitPaymentMethod } from './use-require-visit-payment-method';
import styles from './order-basket-diagnosis-banner.scss';

/**
 * Warning banner at the top of the order basket when the active visit has no payment method
 * recorded at MRU. Informational only: the backend rejects the save.
 */
const OrderBasketPaymentMethodBanner: React.FC<Partial<OrderBasketExtensionProps>> = ({ patient }) => {
  const { t } = useTranslation();
  const patientUuid = patient?.id ?? '';
  const { shouldShowBanner } = useRequireVisitPaymentMethod(patientUuid);

  if (!patientUuid || !shouldShowBanner) {
    return null;
  }

  return (
    <div className={styles.banner}>
      <InlineNotification
        kind="warning"
        lowContrast
        hideCloseButton
        title={t('paymentMethodRequiredToOrder', 'Payment method required')}
        subtitle={t(
          'paymentMethodRequiredToOrderSubtitle',
          'Payment method is not recorded on the current visit. Send the patient to MRU before ordering medications or investigations.',
        )}
      />
    </div>
  );
};

export default OrderBasketPaymentMethodBanner;
