import { DataTableSkeleton } from '@carbon/react';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import EmptyPatientBill from '../../past-patient-bills/patient-bills-dashboard/empty-patient-bill.component';
import { PaymentHistoryTable } from './payment-history-table.component';
import { usePaymentFilterContext } from './usePaymentFilterContext';
import { usePaymentTransactionHistory } from './usePaymentTransactionHistory';

export const PaymentHistoryViewer = () => {
  const { t } = useTranslation();
  const { filters } = usePaymentFilterContext();
  const { bills: filteredBills, isLoading } = usePaymentTransactionHistory(filters);

  const headers = useMemo(
    () => [
      { header: t('billDate', 'Date'), key: 'dateCreated' },
      { header: t('receiptNumber', 'Receipt Number'), key: 'receiptNumber' },
      { header: t('patient', 'Patient'), key: 'patientName' },
      { header: t('services', 'Services'), key: 'serviceCount' },
      { header: t('payments', 'Payments'), key: 'paymentCount' },
      { header: t('billed', 'Billed'), key: 'billedAmount' },
      { header: t('paid', 'Paid'), key: 'totalAmount' },
      { header: t('exempted', 'Exempted'), key: 'exemptedAmount' },
    ],
    [t],
  );
  return (
    <>
      {isLoading ? (
        <DataTableSkeleton headers={headers} aria-label={t('transactionHistory', 'Transaction History')} />
      ) : filteredBills.length > 0 ? (
        <PaymentHistoryTable headers={headers} rows={filteredBills} />
      ) : (
        <EmptyPatientBill
          title={t('noTransactionHistory', 'No transaction history')}
          subTitle={t('noTransactionHistorySubtitle', 'No transaction history loaded for the selected filters')}
        />
      )}
    </>
  );
};
