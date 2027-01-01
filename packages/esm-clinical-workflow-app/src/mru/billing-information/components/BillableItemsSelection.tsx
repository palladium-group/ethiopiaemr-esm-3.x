import React, { useEffect, useMemo } from 'react';
import { Control, FieldErrors, useController } from 'react-hook-form';
import { ComboBox, FormGroup } from '@carbon/react';
import type { TFunction } from 'i18next';
import { findMatchingServicePrice, type BillingFormData } from '../billing-information.resource';
import { useBillableServices, type BillableService } from '../hooks/useBillableServices';
import styles from '../billing-information.scss';

type BillableItemsSelectionProps = {
  control: Control<BillingFormData>;
  errors: FieldErrors<BillingFormData>;
  t: TFunction;
  selectedPaymentModeUuid?: string;
  isEditMode?: boolean;
  isCardValid?: boolean;
  lockedServiceUuid?: string;
};

export const BillableItemsSelection: React.FC<BillableItemsSelectionProps> = ({
  control,
  errors,
  t,
  selectedPaymentModeUuid,
  isEditMode = false,
  isCardValid = false,
  lockedServiceUuid,
}) => {
  const { billableServices, isLoading } = useBillableServices();
  const { field: billableItemField } = useController({
    name: 'billableItem',
    control,
    rules:
      !isEditMode && !isCardValid
        ? { required: t('billableServiceRequired', 'Billable service is required') }
        : undefined,
  });

  // Only show enabled clinical consultation services with a configured price for the selected payment mode
  const filteredBillableServices = useMemo(() => {
    if (!selectedPaymentModeUuid) {
      return [];
    }

    return billableServices.flatMap((service) => {
      if (
        service.serviceStatus !== 'ENABLED' ||
        service.serviceType?.display?.toLowerCase() !== 'clinical consultation'
      ) {
        return [];
      }
      const price = findMatchingServicePrice(service, selectedPaymentModeUuid);
      return price ? [{ id: service.uuid, text: `${service.name} - ${price.price}`, service, price }] : [];
    });
  }, [billableServices, selectedPaymentModeUuid]);

  useEffect(() => {
    if (!lockedServiceUuid || billableItemField.value?.id === lockedServiceUuid) {
      return;
    }
    const matching = filteredBillableServices.find((item) => item.id === lockedServiceUuid);
    if (matching) {
      billableItemField.onChange(matching);
    }
  }, [lockedServiceUuid, filteredBillableServices, billableItemField]);

  const fieldError = errors.billableItem;
  const errorMessage =
    fieldError && typeof fieldError === 'object' && 'message' in fieldError
      ? String(fieldError.message)
      : fieldError
      ? String(fieldError)
      : undefined;

  const selectedItemWithUpdatedPrice = billableItemField.value
    ? filteredBillableServices.find((item) => item.id === billableItemField.value?.id) || billableItemField.value
    : null;

  return (
    <FormGroup className={styles.billableItemsContainer} legendText={t('billableItems', 'Billable Items')}>
      <ComboBox
        id="billable-item-select"
        titleText={t('selectBillableService', 'Select Billable Service')}
        items={filteredBillableServices}
        itemToString={(item) => (item ? item.text : '')}
        onChange={({ selectedItem }) => billableItemField.onChange(selectedItem || null)}
        selectedItem={selectedItemWithUpdatedPrice}
        placeholder={t('selectBillableServicePlaceholder', 'Select a billable service')}
        disabled={isEditMode || isLoading || isCardValid || !selectedPaymentModeUuid || Boolean(lockedServiceUuid)}
        invalid={!!fieldError}
        invalidText={errorMessage}
        helperText={
          isCardValid
            ? t('cardValidConsultationExempt', 'Card is valid. Consultation fee is not required.')
            : !selectedPaymentModeUuid
            ? t('selectPaymentMethodFirst', 'Select a payment method first to see configured service prices.')
            : filteredBillableServices.length === 0
            ? t(
                'noBillableItemsForPaymentMode',
                'No consultation services have a configured price for the selected payment method.',
              )
            : undefined
        }
      />
    </FormGroup>
  );
};
