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

/**
 * Who took the payment, e.g. "finance finance finance (finance)".
 * Don't use bill.cashier: the backend sets it to whoever created the bill, which is usually the clinician
 * whose order generated it, not a cashier.
 * The payment REST resource (kenyaEMRCashier PaymentResource) only exposes the payment creator's display
 * name (`cashierName`, user.getDisplayString()), with no uuid, so cashiers are identified by this name.
 * It includes the username, which is unique, so two people with the same full name still stay apart here.
 */
export const paymentCashier = (payment: MappedBill['payments'][number]) => payment.cashierName;

/**
 * Whether a timesheet belongs to the cashier who took a payment.
 * Timesheets name a provider ("12-5 - finance finance finance": identifier - person name), while payments
 * name a user ("finance finance finance (finance)": person name (username)). With no shared id, we split the
 * provider display on " - " to get the person name, then check that the payment's name starts with it.
 * Limit: two cashiers with the same full name match each other's timesheets.
 * shortcut: name match, until PaymentResource exposes the payment creator's provider uuid; then compare uuids
 * and delete this function.
 */
export const isCashierTimesheet = (providerDisplay: string, cashierName: string) => {
  const personName = providerDisplay.split(' - ').pop().trim();
  return cashierName === personName || cashierName.startsWith(`${personName} `);
};

const createCashierFilter =
  (cashiers: Array<string>) =>
  (bill: MappedBill): MappedBill =>
    cashiers.length
      ? { ...bill, payments: bill.payments.filter((payment) => cashiers.includes(paymentCashier(payment))) }
      : bill;

const createTimesheetFilter =
  (timesheet: Filter['timesheet']) =>
  (bill: MappedBill): MappedBill => {
    if (!timesheet) {
      return bill;
    }
    const clockIn = new Date(timesheet.clockIn).getTime();
    const clockOut = timesheet.clockOut ? new Date(timesheet.clockOut).getTime() : Infinity;
    return {
      ...bill,
      payments: bill.payments.filter((payment) => {
        const paidAt = new Date(payment.dateCreated).getTime();
        return paymentCashier(payment) === timesheet.cashierName && paidAt >= clockIn && paidAt <= clockOut;
      }),
    };
  };

// Main filtering function
export const filterBills = (bills: Array<MappedBill>, filters: Filter): Array<MappedBill> => {
  const { paymentMethods = [], serviceTypes = [], cashiers = [], status, timesheet } = filters;
  const billsWithFilteredPayments = bills
    .map(createPaymentMethodFilter(paymentMethods))
    .map(createCashierFilter(cashiers))
    .map(createTimesheetFilter(timesheet));

  const otherFilters = [
    createServiceTypesFilter(serviceTypes),
    (bill: MappedBill) => !status || bill.status === status,
    // exemptions take no payment, so no cashier took them
    (bill: MappedBill) =>
      bill.payments.length > 0 ||
      (!cashiers.length && includesExemptions(paymentMethods) && bill.lineItems.some(isExemptedItem)),
  ];

  return billsWithFilteredPayments.filter((bill) => otherFilters.every((filterFn) => filterFn(bill)));
};
