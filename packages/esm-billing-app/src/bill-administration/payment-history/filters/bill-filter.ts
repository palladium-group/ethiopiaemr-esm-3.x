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

/** Who took the payment. Bills also carry a cashier, but that is whoever created the bill (often a clinician). */
export const paymentCashier = (payment: MappedBill['payments'][number]) => payment.cashierName;

// shortcut: timesheets name a provider and payments name a user, with no shared id, so match on the person's name;
// match on uuid once the payment REST representation exposes the creator's provider.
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
