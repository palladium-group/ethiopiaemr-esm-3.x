import React, { useEffect, useRef } from 'react';
import {
  Button,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import { Close } from '@carbon/react/icons';
import { useTranslation } from 'react-i18next';
import { formatDate, formatDatetime, parseDate } from '@openmrs/esm-framework';
import { LineItem, MappedBill } from '../../types';
import { useCurrencyFormatting } from '../../helpers/currency';
import { isExemptedItem } from './filters/bill-filter';
import styles from './payment-history.scss';

export const itemTotal = (item: LineItem) => item.price * item.quantity;
/** Short, single-line bill date; MappedBill.dateCreated is the long form that wraps in table cells. */
export const formatBillDate = (bill: MappedBill) =>
  bill.dateCreatedUnformatted
    ? formatDate(parseDate(bill.dateCreatedUnformatted), { mode: 'standard', noToday: true, time: false })
    : '--';

/** Side drawer with a bill's services (grouped by how they were settled) and its payments. */
export const BillDetailsDrawer = ({ bill, onClose }: { bill: MappedBill; onClose: () => void }) => {
  const { t } = useTranslation();
  const { format } = useCurrencyFormatting();
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // payments are recorded per bill, not per item, so paid items are grouped under the bill's payment modes
  const paymentModes = [...new Set(bill.payments.map((payment) => payment.instanceType?.name))].join(' + ');
  const paidItems = bill.lineItems.filter((item) => !isExemptedItem(item));
  const exemptedItems = bill.lineItems.filter(isExemptedItem);
  const groups = [
    { label: paymentModes || t('paid', 'Paid'), items: paidItems },
    { label: t('exempted', 'Exempted'), items: exemptedItems },
  ].filter(({ items }) => items.length > 0);
  const title = `${t('receipt', 'Receipt')} ${bill.receiptNumber}`;
  const payments = [...bill.payments].sort((a, b) => a.dateCreated - b.dateCreated);

  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- backdrop; Escape and the close button cover keyboard users */}
      <div className={styles.drawerBackdrop} aria-hidden onClick={onClose} />
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label={title}>
        <header className={styles.drawerHeader}>
          <div>
            <h4>{title}</h4>
            <p className={styles.secondaryText}>
              {bill.patientName} · {bill.identifier} · {formatBillDate(bill)}
            </p>
          </div>
          <Button
            ref={closeButton}
            kind="ghost"
            size="sm"
            hasIconOnly
            renderIcon={Close}
            iconDescription={t('close', 'Close')}
            onClick={onClose}
          />
        </header>
        <div className={styles.drawerBody}>
          <Tabs>
            <TabList aria-label={title} contained fullWidth>
              <Tab>
                {t('services', 'Services')} ({bill.lineItems.length})
              </Tab>
              <Tab>
                {t('payments', 'Payments')} ({bill.payments.length})
              </Tab>
            </TabList>
            <TabPanels>
              <TabPanel className={styles.drawerPanel}>
                {groups.map(({ label, items }) => (
                  <section key={label} className={styles.drawerSection}>
                    <h6>
                      {label} ({items.length})
                    </h6>
                    <Table size="sm" useZebraStyles aria-label={label}>
                      <TableHead>
                        <TableRow>
                          <TableHeader>{t('service', 'Service')}</TableHeader>
                          <TableHeader className={styles.numeric}>{t('quantity', 'Quantity')}</TableHeader>
                          <TableHeader className={styles.numeric}>{t('amount', 'Amount')}</TableHeader>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {items.map((item) => (
                          <TableRow key={item.uuid}>
                            <TableCell>{item.billableService}</TableCell>
                            <TableCell className={styles.numeric}>{item.quantity}</TableCell>
                            <TableCell className={styles.numeric}>{format(itemTotal(item))}</TableCell>
                          </TableRow>
                        ))}
                        <TableRow>
                          <TableCell>
                            <strong>{t('total', 'Total')}</strong>
                          </TableCell>
                          <TableCell />
                          <TableCell className={styles.numeric}>
                            <strong>{format(items.reduce((sum, item) => sum + itemTotal(item), 0))}</strong>
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </section>
                ))}
              </TabPanel>
              <TabPanel className={styles.drawerPanel}>
                {bill.payments.length ? (
                  <Table size="sm" useZebraStyles aria-label={t('payments', 'Payments')}>
                    <TableHead>
                      <TableRow>
                        <TableHeader>{t('billDate', 'Date')}</TableHeader>
                        <TableHeader>{t('paymentMode', 'Payment Mode')}</TableHeader>
                        <TableHeader className={styles.numeric}>{t('amount', 'Amount')}</TableHeader>
                        <TableHeader>{t('reference', 'Reference')}</TableHeader>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {payments.map((payment) => (
                        <TableRow key={payment.uuid}>
                          <TableCell className={styles.noWrap}>
                            {formatDatetime(new Date(payment.dateCreated), { mode: 'standard', noToday: true })}
                          </TableCell>
                          <TableCell>{payment.instanceType?.name}</TableCell>
                          <TableCell className={styles.numeric}>{format(payment.amountTendered)}</TableCell>
                          <TableCell>{payment.attributes.map(({ value }) => value).join(', ') || '--'}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow>
                        <TableCell>
                          <strong>{t('total', 'Total')}</strong>
                        </TableCell>
                        <TableCell />
                        <TableCell className={styles.numeric}>
                          <strong>
                            {format(bill.payments.reduce((sum, payment) => sum + payment.amountTendered, 0))}
                          </strong>
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    </TableBody>
                  </Table>
                ) : (
                  <p className={styles.secondaryText}>
                    {t('noPaymentsAllExempted', 'No payments. Every service on this bill was exempted.')}
                  </p>
                )}
              </TabPanel>
            </TabPanels>
          </Tabs>
        </div>
      </aside>
    </>
  );
};
