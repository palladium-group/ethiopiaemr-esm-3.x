import React, { useState } from 'react';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@carbon/react';
import { Dashboard, CloudMonitoring, Hospital } from '@carbon/react/icons';
import { ExtensionSlot, InPatientPictogram, PageHeader, PageHeaderContent } from '@openmrs/esm-framework';
import styles from './home-page.scss';
import { useTranslation } from 'react-i18next';
import AllWardsView from '../ethiopia/all-wards/all-wards-view.component';
import WardsLineList from '../ward-view/linelist-wards/WardsLineList';
import WardSelector from './ward-selector.component';

const HomePageComponent = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<number>(0);

  const handleTabChange = ({ selectedIndex }) => {
    setActiveTab(selectedIndex);
  };

  return (
    <div className={styles.contentArea}>
      <PageHeader className={styles.pageHeader}>
        <PageHeaderContent title={t('wards', 'Wards')} illustration={<InPatientPictogram />} />
        <ExtensionSlot name="provider-banner-info-slot" />
      </PageHeader>
      <div className={styles.tabsContainer}>
        <Tabs onChange={handleTabChange}>
          <TabList contained>
            <Tab renderIcon={Hospital}>{t('allWards', 'All wards')}</Tab>
            <Tab renderIcon={Dashboard}>{t('chooseAWard', 'Choose a ward')}</Tab>
            <Tab renderIcon={CloudMonitoring}>{t('inpatientMetrics', 'Inpatient Metrics')}</Tab>
          </TabList>
          <TabPanels>
            <TabPanel>{activeTab === 0 && <AllWardsView />}</TabPanel>
            <TabPanel>{activeTab === 1 && <WardSelector />}</TabPanel>
            <TabPanel>{activeTab === 2 && <WardsLineList />}</TabPanel>
          </TabPanels>
        </Tabs>
      </div>
    </div>
  );
};

export default HomePageComponent;
