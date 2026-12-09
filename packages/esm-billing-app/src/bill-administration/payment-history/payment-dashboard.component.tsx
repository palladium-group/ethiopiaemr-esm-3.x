import React, { useState } from 'react';
import { Dashboard, CloudMonitoring } from '@carbon/react/icons';
import { Tabs, TabList, Tab, TabPanels, TabPanel, Layer } from '@carbon/react';
import styles from './payment-dashboard.scss';
import { useTranslation } from 'react-i18next';
import { PaymentFilterProvider } from './usePaymentFilterContext';
import { FilterDashboard } from './filters/filter-dashboard';
import { PaymentHistoryViewer } from './payment-history-viewer.component';
import { PaymentBreakdown } from './payment-breakdown.component';
import BillingHeader from '../../billing-header/billing-header.component';
import { PaymentStatsSummary } from './payment-stats-summary.component';

const PaymentDashboard = () => {
  const { t } = useTranslation();
  const [selectedTab, setSelectedTab] = useState(0);

  return (
    <PaymentFilterProvider>
      <BillingHeader title={t('paymentHistory', 'Payment History')} />
      <div className={styles.content}>
        <FilterDashboard />
        <PaymentStatsSummary />
        <Layer className={styles.paymentDashboard}>
          <Tabs selectedIndex={selectedTab} onChange={({ selectedIndex }) => setSelectedTab(selectedIndex)}>
            <TabList aria-label={t('listOfTabs', 'List of tabs on transactions')} contained>
              <Tab renderIcon={Dashboard}>{t('transactionHistory', 'Transaction History')}</Tab>
              <Tab renderIcon={CloudMonitoring}>{t('breakdown', 'Breakdown')}</Tab>
            </TabList>
            <TabPanels>
              <TabPanel className={styles.tabPanel}>
                <PaymentHistoryViewer />
              </TabPanel>
              <TabPanel className={styles.tabPanel}>
                <PaymentBreakdown onShowBills={() => setSelectedTab(0)} />
              </TabPanel>
            </TabPanels>
          </Tabs>
        </Layer>
      </div>
    </PaymentFilterProvider>
  );
};

export default PaymentDashboard;
