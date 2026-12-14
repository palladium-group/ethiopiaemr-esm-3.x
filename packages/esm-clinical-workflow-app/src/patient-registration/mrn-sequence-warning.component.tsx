import React from 'react';
import { Button, InlineNotification } from '@carbon/react';
import { useTranslation } from 'react-i18next';
import type { ResolvedIdentifierConfig } from './identifier-source.resource';

export function getMrnSequenceLabels(
  identifierConfig: ResolvedIdentifierConfig | undefined,
  fallbackSourceName: string,
) {
  return {
    sourceName: identifierConfig?.sourceDetails?.name || identifierConfig?.sourceDetails?.display || fallbackSourceName,
    startBase: String(identifierConfig?.sourceDetails?.firstIdentifierBase ?? '195000'),
  };
}

interface MrnSequenceWarningProps {
  identifierConfig?: ResolvedIdentifierConfig;
  error?: unknown;
  isValidating?: boolean;
  onRetry?: () => void;
  className?: string;
}

export const MrnSequenceWarning: React.FC<MrnSequenceWarningProps> = ({
  identifierConfig,
  error,
  isValidating,
  onRetry,
  className,
}) => {
  const { t } = useTranslation();

  let notification: { kind: 'error' | 'warning'; title: string; subtitle: string } | null = null;

  if (error) {
    notification = {
      kind: 'error',
      title: t('mrnVerificationFailedTitle', 'Could not verify MRN sequence state'),
      subtitle: t(
        'mrnVerificationFailedBannerSubtitle',
        'Unable to verify whether the MRN sequence has started. Retry verification before registering a patient.',
      ),
    };
  } else if (identifierConfig?.isMissingAutoGenerationOption) {
    notification = {
      kind: 'warning',
      title: t('mrnAutoGenMissingTitle', 'MRN auto-generation option is not configured'),
      subtitle: t(
        'mrnAutoGenMissingSubtitle',
        'No active Auto-Generation Option is linked for MRN. Ask an administrator to configure one in Legacy Admin (Manage Auto Generation Options) before registering patients.',
      ),
    };
  } else if (identifierConfig?.isSequenceUninitialized) {
    notification = {
      kind: 'warning',
      title: t('mrnSequenceNotStartedTitle', 'MRN sequence has not started yet'),
      subtitle: t(
        'mrnSequenceNotStartedSubtitle',
        'No MRN has been generated from "{{sourceName}}" yet. Registering the first patient will permanently start MRN numbering from {{startBase}}. Ask an administrator to update the starting number in Legacy Admin (Manage Identifier Sources) before saving the first patient if a different start number is needed.',
        getMrnSequenceLabels(identifierConfig, t('defaultMrnSource', 'default MRN source')),
      ),
    };
  }

  if (!notification) {
    return null;
  }

  return (
    <div className={className}>
      <InlineNotification kind={notification.kind} lowContrast hideCloseButton {...notification} />
      {error && onRetry ? (
        <Button kind="tertiary" size="sm" style={{ marginTop: '0.5rem' }} disabled={isValidating} onClick={onRetry}>
          {isValidating ? t('retrying', 'Retrying...') : t('retry', 'Retry')}
        </Button>
      ) : null}
    </div>
  );
};
