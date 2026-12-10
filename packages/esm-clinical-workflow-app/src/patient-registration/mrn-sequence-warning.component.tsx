import React from 'react';
import { InlineNotification } from '@carbon/react';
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
  className?: string;
}

export const MrnSequenceWarning: React.FC<MrnSequenceWarningProps> = ({ identifierConfig, className }) => {
  const { t } = useTranslation();

  if (identifierConfig?.isMissingAutoGenerationOption) {
    return (
      <InlineNotification
        className={className}
        kind="warning"
        lowContrast
        hideCloseButton
        title={t('mrnAutoGenMissingTitle', 'MRN auto-generation option is not configured')}
        subtitle={t(
          'mrnAutoGenMissingSubtitle',
          'No active Auto-Generation Option is linked for MRN. Ask an administrator to configure one in Legacy Admin (Manage Auto Generation Options) before registering patients.',
        )}
      />
    );
  }

  if (!identifierConfig?.isSequenceUninitialized) {
    return null;
  }

  const { sourceName, startBase } = getMrnSequenceLabels(identifierConfig, t('defaultMrnSource', 'default MRN source'));

  return (
    <InlineNotification
      className={className}
      kind="warning"
      lowContrast
      hideCloseButton
      title={t('mrnSequenceNotStartedTitle', 'MRN sequence has not started yet')}
      subtitle={t(
        'mrnSequenceNotStartedSubtitle',
        'No MRN has been generated from "{{sourceName}}" yet. Registering the first patient will permanently start MRN numbering from {{startBase}}. Ask an administrator to update the starting number in Legacy Admin (Manage Identifier Sources) before saving the first patient if a different start number is needed.',
        { sourceName, startBase },
      )}
    />
  );
};
