import React from 'react';
import { Button } from '@carbon/react';
import { InPatientPictogram, navigate, PageHeader, PageHeaderContent, showModal } from '@openmrs/esm-framework';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChangeCatalog } from '@carbon/react/icons';

import styles from './linelist-wards.scss';

interface HeaderProps {
  title: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  /** Single-ward pages can return to the ward list or switch wards. The all-wards page does not. */
  showWardNavigation?: boolean;
}

const Header: React.FC<HeaderProps> = ({ title, actions, children, showWardNavigation = true }) => {
  const { t } = useTranslation();

  const handleSwitchWard = () => {
    const dispose = showModal('ward-switch-modal', {
      closeModal: () => dispose(),
    });
  };
  return (
    <PageHeader className={styles.pageHeader}>
      <PageHeaderContent
        className={styles.pageHeaderContent}
        title={title}
        illustration={<InPatientPictogram className={styles.pageIllustration} />}
      />
      <div className={styles.pageHeaderRight}>
        <div className={styles.pageHeaderActions}>
          {showWardNavigation ? (
            <>
              <Button
                size="sm"
                kind="ghost"
                className={styles.headerLink}
                renderIcon={ArrowRight}
                onClick={() => navigate({ to: `${globalThis.spaBase}/home/ward?view=both` })}>
                {t('backToWards', 'Back to Wards')}
              </Button>
              <Button
                size="sm"
                kind="ghost"
                className={styles.headerLink}
                renderIcon={ChangeCatalog}
                onClick={handleSwitchWard}>
                {t('switchWard', 'Switch Ward')}
              </Button>
            </>
          ) : null}
          {actions}
        </div>
        {children}
      </div>
    </PageHeader>
  );
};

export default Header;
