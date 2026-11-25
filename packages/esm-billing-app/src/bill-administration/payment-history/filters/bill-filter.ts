import { Filter, LineItem, MappedBill, PaymentStatus } from '../../../types';

// Exemptions are a line-item status, not a payment mode, but cashiers filter on them alongside the modes.
export const EXEMPTED_FILTER = 'Exempted';

export const isExemptedItem = (item: LineItem) => item.paymentStatus === PaymentStatus.EXEMPTED;

/** Whether exempted items belong in the report for the chosen payment types (none chosen means all). */
export const includesExemptions = (paymentMethods: Array<string> = []) =>
  !paymentMethods.length || paymentMethods.includes(EXEMPTED_FILTER);

const createPaymentMethodFilter =
  (paymentMethods: Array<string>) =>
  (bill: MappedBill): MappedBill => {
    // If no payment methods specified, return original bill
    if (!paymentMethods || paymentMethods.length === 0) {
      return bill;
    }
    const paymentModes = paymentMethods.filter((method) => method !== EXEMPTED_FILTER);

    // Create a new bill object with filtered payments
    return {
      ...bill,
      payments: bill.payments.filter((payment) =>
        paymentModes.some((method) => payment.instanceType.name.toLowerCase() === method.toLowerCase()),
      ),
    };
  };

const createServiceTypesFilter =
  (serviceUuids: Array<string>) =>
  (bill: MappedBill): boolean => {
    if (!serviceUuids || serviceUuids.length === 0) {
      return true;
    }
    return bill.lineItems.some((item) => serviceUuids.includes(item.serviceTypeUuid));
  };

// Main filtering function
export const filterBills = (bills: Array<MappedBill>, filters: Filter): Array<MappedBill> => {
  const { paymentMethods = [], serviceTypes = [], cashiers = [], status } = filters;
  const billsWithFilteredPayments = bills.map(createPaymentMethodFilter(paymentMethods));

  const otherFilters = [
    createServiceTypesFilter(serviceTypes),
    (bill: MappedBill) => !cashiers.length || cashiers.includes(bill.cashier?.uuid),
    (bill: MappedBill) => !status || bill.status === status,
    (bill: MappedBill) =>
      bill.payments.length > 0 || (includesExemptions(paymentMethods) && bill.lineItems.some(isExemptedItem)),
  ];

  return billsWithFilteredPayments.filter((bill) => otherFilters.every((filterFn) => filterFn(bill)));
};
