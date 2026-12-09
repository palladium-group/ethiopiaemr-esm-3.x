import { Button, InlineNotification, Tile } from '@carbon/react';
import { Renew } from '@carbon/react/icons';
import React from 'react';
import { useTranslation } from 'react-i18next';

type WardListErrorProps = {
  title: string;
  onRetry(): void;
};

export const WardListError: React.FC<WardListErrorProps> = ({ title, onRetry }) => {
  const { t } = useTranslation();

  return (
    <Tile>
      <InlineNotification
        kind="error"
        lowContrast
        hideCloseButton
        title={title}
        subtitle={t(
          'wardListLoadError',
          'The request failed, so this list is incomplete. Retry to load the patients again.',
        )}
      />
      <Button kind="ghost" size="md" renderIcon={Renew} onClick={onRetry}>
        {t('retry', 'Retry')}
      </Button>
    </Tile>
  );
};
