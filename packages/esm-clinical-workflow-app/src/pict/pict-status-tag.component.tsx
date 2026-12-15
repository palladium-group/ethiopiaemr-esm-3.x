import React from 'react';
import { useTranslation } from 'react-i18next';
import { Tag } from '@carbon/react';
import { formatDate } from '@openmrs/esm-framework';
import type { PictStatus } from './pict.resource';
import styles from './pict-status-tag.scss';

const statusTagType: Record<PictStatus, 'gray' | 'blue' | 'warm-gray' | 'green' | 'red' | 'purple'> = {
  pending: 'gray',
  inProgress: 'blue',
  declined: 'warm-gray',
  negative: 'green',
  positive: 'red',
  inconclusive: 'purple',
};

interface PictStatusTagProps {
  status: PictStatus;
  /** Shown beside an inconclusive result. */
  retestDate?: string;
}

/** PICT status as a tag, with the retest date beside it (kept out of the tag so it is not truncated). */
const PictStatusTag: React.FC<PictStatusTagProps> = ({ status, retestDate }) => {
  const { t } = useTranslation();

  const labels: Record<PictStatus, string> = {
    pending: t('pictWaiting', 'Waiting'),
    inProgress: t('pictInProgress', 'In progress'),
    declined: t('pictNotTested', 'Not tested'),
    positive: t('pictPositive', 'Positive'),
    negative: t('pictNegative', 'Negative'),
    inconclusive: t('pictInconclusive', 'Inconclusive'),
  };

  return (
    <div className={styles.statusCell}>
      <Tag size="sm" type={statusTagType[status]}>
        {labels[status]}
      </Tag>
      {status === 'inconclusive' && retestDate && (
        <span className={styles.statusDetail}>
          {t('pictRetestOn', 'Retest on {{date}}', { date: formatDate(new Date(retestDate), { time: false }) })}
        </span>
      )}
    </div>
  );
};

export default PictStatusTag;
