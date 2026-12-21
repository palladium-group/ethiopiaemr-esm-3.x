import React, { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { Money } from '@carbon/react/icons';
import { ConfigurableLink, ExtensionSlot, showSnackbar, useConfig } from '@openmrs/esm-framework';
import { useTranslation } from 'react-i18next';
import type { QueueEntry } from '../types';
import QueuePriority, { type PriorityConfig } from './components/queue-priority.component';
import { useQueueEntryBillingStatus } from './useQueueEntryBillingStatus';
import { useQueueEntryBillingContext } from './queue-entry-billing-context';
import styles from './service-queue-table.scss';

const extensionColumnIds = new Set(['transfer-status', 'room-assignment', 'actions']);

const defaultColumnHeaders: Record<string, string> = {
  'patient-name': 'Patient Name',
  'queue-number': 'Queue Number',
  'coming-from': 'Coming From',
  priority: 'Priority',
  status: 'Status',
  'transfer-status': 'Linkage',
  'room-assignment': 'Desk',
  queue: 'Queue',
  'wait-time': 'Wait Time',
  actions: 'Actions',
};

interface ServiceQueuesTableConfig {
  visitQueueNumberAttributeUuid?: string;
  customPatientChartUrl?: string;
  priorityConfigs?: PriorityConfig[];
  queueTables?: {
    columnDefinitions?: Array<{ id: string; columnType?: string; header?: string }>;
    tableDefinitions?: Array<{ columns: string[] }>;
  };
}

export function useFilteredQueueTableColumnIds() {
  const config = useConfig<ServiceQueuesTableConfig>({
    externalModuleName: '@openmrs/esm-service-queues-app',
  });

  return config.queueTables?.tableDefinitions?.[0]?.columns ?? [];
}

export function getColumnHeader(columnId: string, config: ServiceQueuesTableConfig): string {
  const header = config.queueTables?.columnDefinitions?.find((column) => column.id === columnId)?.header;
  if (columnId === 'room-assignment' && header?.trim().toLowerCase() === 'room') {
    return defaultColumnHeaders[columnId];
  }
  return header ?? defaultColumnHeaders[columnId] ?? columnId;
}

export function isExtensionColumn(columnId: string, config: ServiceQueuesTableConfig): boolean {
  const columnDef = config.queueTables?.columnDefinitions?.find((column) => column.id === columnId);
  return columnDef?.columnType === 'extension' || extensionColumnIds.has(columnId);
}

export function getQueueEntrySearchValue(
  queueEntry: QueueEntry,
  columnId: string,
  visitQueueNumberAttributeUuid?: string,
): string {
  switch (columnId) {
    case 'patient-name':
      return queueEntry.patient?.person?.display ?? queueEntry.patient?.display ?? '';
    case 'queue-number':
      return String(
        queueEntry.visit?.attributes?.find(
          (attribute) => attribute?.attributeType?.uuid === visitQueueNumberAttributeUuid,
        )?.value ?? '',
      );
    case 'coming-from':
      return queueEntry.queueComingFrom?.display ?? '';
    case 'priority':
      return queueEntry.priority?.display ?? '';
    case 'status':
      return queueEntry.status?.display ?? '';
    case 'queue':
      return queueEntry.queue?.display ?? '';
    default:
      return '';
  }
}

interface FilteredQueueTableCellProps {
  columnId: string;
  queueEntry: QueueEntry;
}

function QueuePatientNameCell({ queueEntry, config }: { queueEntry: QueueEntry; config: ServiceQueuesTableConfig }) {
  const { t } = useTranslation();
  const contextBillingStatus = useQueueEntryBillingContext();
  const fallbackBillingStatus = useQueueEntryBillingStatus(contextBillingStatus ? null : queueEntry);
  const billingStatus = contextBillingStatus ?? fallbackBillingStatus;
  const patientDisplayName = queueEntry.patient?.person?.display ?? queueEntry.patient?.display ?? '--';

  if (!billingStatus.isCleared) {
    const handleBlockedClick = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      showSnackbar({
        title: t('patientNotCleared', 'Patient Not Cleared for Service'),
        subtitle: billingStatus.message,
        kind: 'warning',
        isLowContrast: false,
      });
    };

    return (
      <span className={styles.patientNameCell}>
        <span
          role="button"
          tabIndex={0}
          onClick={handleBlockedClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              handleBlockedClick(e as unknown as React.MouseEvent);
            }
          }}
          className={styles.blockedPatientNameLink}
          title={billingStatus.message}>
          <Money size={16} className={styles.blockedMoneyIcon} />
          <span>{patientDisplayName}</span>
        </span>
      </span>
    );
  }

  return (
    <span className={styles.patientNameCell}>
      <ConfigurableLink to={config.customPatientChartUrl} templateParams={{ patientUuid: queueEntry.patient.uuid }}>
        {patientDisplayName}
      </ConfigurableLink>
    </span>
  );
}

export const FilteredQueueTableCell: React.FC<FilteredQueueTableCellProps> = ({ columnId, queueEntry }) => {
  const config = useConfig<ServiceQueuesTableConfig>({
    externalModuleName: '@openmrs/esm-service-queues-app',
  });

  if (isExtensionColumn(columnId, config)) {
    return <ExtensionSlot name={`queue-table-${columnId}-slot`} state={{ queueEntry }} />;
  }

  switch (columnId) {
    case 'patient-name':
      return <QueuePatientNameCell queueEntry={queueEntry} config={config} />;
    case 'queue-number': {
      const queueNumber = queueEntry.visit?.attributes?.find(
        (attribute) => attribute?.attributeType?.uuid === config.visitQueueNumberAttributeUuid,
      )?.value;
      return <span>{queueNumber ?? '--'}</span>;
    }
    case 'coming-from':
      return <span>{queueEntry.queueComingFrom?.display ?? '--'}</span>;
    case 'priority':
      if (!queueEntry.priority) {
        return <span>--</span>;
      }
      return (
        <QueuePriority
          priority={queueEntry.priority}
          priorityComment={queueEntry.priorityComment}
          priorityConfigs={config.priorityConfigs ?? []}
        />
      );
    case 'status':
      return <span>{queueEntry.status?.display ?? '--'}</span>;
    case 'queue':
      return <span>{queueEntry.queue?.display ?? '--'}</span>;
    case 'wait-time':
      return <WaitTimeCell queueEntry={queueEntry} />;
    default:
      return null;
  }
};

function WaitTimeCell({ queueEntry }: { queueEntry: QueueEntry }) {
  const startedAt = dayjs(queueEntry.startedAt).toDate();
  const endedAt = queueEntry.endedAt ? dayjs(queueEntry.endedAt).toDate() : null;
  const [currentTime, setCurrentTime] = useState(dayjs());

  useEffect(() => {
    const handle = setInterval(() => setCurrentTime(dayjs()), 60000);
    return () => clearInterval(handle);
  }, []);

  const endedTime = endedAt ? dayjs(endedAt) : currentTime;
  const totalMinutes = endedTime.diff(startedAt, 'minutes');
  const hours = Math.trunc(totalMinutes / 60);
  const minutes = Math.trunc(totalMinutes % 60);

  if (Math.abs(hours) > 0) {
    return (
      <span>
        {hours} hour(s) and {Math.abs(minutes)} minute(s)
      </span>
    );
  }

  return <span>{minutes} minute(s)</span>;
}
