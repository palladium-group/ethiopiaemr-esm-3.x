import React from 'react';
import { Button } from '@carbon/react';
import { useTranslation } from 'react-i18next';
import {
  isDesktop,
  showModal,
  useConfig,
  useLayoutType,
  userHasAccess,
  useSession,
  useVisit,
} from '@openmrs/esm-framework';
import type { ClinicalWorkflowConfig } from '../config-schema';
import { Permissions } from '../permission/permissions.constants';
import QueuePriority, { type PriorityConfig } from '../queue-room/components/queue-priority.component';
import { useActiveQueueEntry } from './finish-service.resource';
import styles from './patient-banner-queue-entry-status.scss';

/**
 * Replaces upstream `queue-patient-info-queue-entry-status` in `patient-banner-tags-slot`
 * so queue status stays visible while the Move button requires `o3: Manage Queue Entries`.
 */
const PatientBannerQueueEntryStatus: React.FC<{ patientUuid?: string; renderedFrom?: string }> = ({
  patientUuid,
  renderedFrom,
}) => {
  const { t } = useTranslation();
  const layout = useLayoutType();
  const session = useSession();
  const isPatientChart = renderedFrom === 'patient-chart' && Boolean(patientUuid);
  const { finishedServiceQueueStatusUuid } = useConfig<ClinicalWorkflowConfig>();
  const { priorityConfigs } = useConfig<{ priorityConfigs?: PriorityConfig[] }>({
    externalModuleName: '@openmrs/esm-service-queues-app',
  });
  const { activeVisit } = useVisit(isPatientChart ? patientUuid : null);
  const { queueEntry } = useActiveQueueEntry(
    isPatientChart ? patientUuid : undefined,
    finishedServiceQueueStatusUuid,
    activeVisit?.uuid,
  );

  if (!isPatientChart || !queueEntry) {
    return null;
  }

  const canManageQueueEntries = userHasAccess(Permissions.ManageQueueEntries, session?.user);

  return (
    <div className={styles.queueEntryStatusContainer}>
      <span>{queueEntry.queue?.name ?? queueEntry.queue?.display}</span>
      {queueEntry.priority && (
        <QueuePriority
          priority={queueEntry.priority}
          priorityComment={queueEntry.priorityComment}
          priorityConfigs={priorityConfigs ?? []}
        />
      )}
      {canManageQueueEntries && (
        <Button
          kind="ghost"
          size={isDesktop(layout) ? 'sm' : 'lg'}
          onClick={() => {
            const dispose = showModal('ethiopia-move-queue-entry-modal', {
              closeModal: () => dispose(),
              queueEntry,
            });
          }}>
          {t('move', 'Move')}
        </Button>
      )}
    </div>
  );
};

export default PatientBannerQueueEntryStatus;
