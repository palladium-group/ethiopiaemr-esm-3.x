import React from 'react';
import { InlineNotification } from '@carbon/react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { showSnackbar, type Visit } from '@openmrs/esm-framework';
import { invalidateVisitCache } from './triage.resource';
import {
  formatQueueEntriesDisplay,
  getErrorMessage,
  isDuplicateQueueEntryError,
  postAtomicQueueAssignment,
} from './triage-queue-assignment.resource';

export const ActiveQueueWarning: React.FC<{ activeQueueDisplay: string | null }> = ({ activeQueueDisplay }) => {
  const { t } = useTranslation();

  return (
    <InlineNotification
      kind="warning"
      lowContrast
      hideCloseButton
      title={t('patientAlreadyInActiveQueue', 'Patient is already in a queue')}
      subtitle={
        activeQueueDisplay
          ? t(
              'patientWillBeRemovedFromPreviousQueue',
              'This patient is currently assigned to {{queueName}}. Assigning them to a new queue will remove them from their previous queue.',
              { queueName: activeQueueDisplay },
            )
          : t(
              'patientWillBeRemovedFromPreviousQueueGeneric',
              'This patient is already assigned to another queue. Assigning them to a new queue will remove them from their previous queue.',
            )
      }
    />
  );
};

export function getQueueAssignmentSubmitLabel(t: TFunction, isSubmitting: boolean, hasActiveQueueEntry: boolean) {
  if (isSubmitting) {
    return hasActiveQueueEntry
      ? `${t('reassigningPatientToQueue', 'Reassigning patient to queue')}...`
      : `${t('addingPatientToQueue', 'Adding patient to queue')}...`;
  }
  return hasActiveQueueEntry
    ? t('reassignPatientToQueue', 'Reassign patient to queue')
    : t('addPatientToQueue', 'Add patient to queue');
}

export async function assignPatientToQueue({
  activeVisit,
  patientUuid,
  queueLocation,
  queueService,
  priority,
  statusUuid,
  sortWeight,
  visitQueueNumberAttributeUuid,
  assignedQueueVisitAttributeTypeUuid,
  mutateQueueEntries,
  t,
}: {
  activeVisit: Visit;
  patientUuid: string;
  queueLocation: string;
  queueService: string;
  priority: string;
  statusUuid: string;
  sortWeight: number;
  visitQueueNumberAttributeUuid?: string;
  assignedQueueVisitAttributeTypeUuid: string;
  mutateQueueEntries: () => void;
  t: TFunction;
}): Promise<boolean> {
  try {
    const response = await postAtomicQueueAssignment({
      visitUuid: activeVisit.uuid,
      patientUuid,
      queueUuid: queueService,
      locationUuid: queueLocation,
      priorityUuid: priority,
      statusUuid,
      sortWeight,
      visitQueueNumberAttributeTypeUuid: visitQueueNumberAttributeUuid,
      assignedQueueVisitAttributeTypeUuid,
    });
    const removedEntries = response?.data?.removedQueueEntries ?? [];
    const previousQueueName = formatQueueEntriesDisplay(removedEntries);

    invalidateVisitCache(patientUuid);
    mutateQueueEntries();
    showSnackbar({
      kind: 'success',
      isLowContrast: true,
      title:
        removedEntries.length > 0
          ? t('patientReassignedToQueue', 'Patient reassigned to queue')
          : t('addedPatientToQueue', 'Added patient to queue'),
      subtitle:
        removedEntries.length > 0 && previousQueueName
          ? t('removedFromPreviousQueueAndAssigned', 'Removed from {{previousQueue}} and assigned to the new queue.', {
              previousQueue: previousQueueName,
            })
          : t('queueEntryAddedSuccessfully', 'Queue entry added successfully'),
    });
    return true;
  } catch (error) {
    if (isDuplicateQueueEntryError(error)) {
      showSnackbar({
        title: t('patientAlreadyInQueue', 'Patient already in queue'),
        kind: 'warning',
        subtitle: t('duplicateQueueEntry', 'This patient is already in the selected queue.'),
      });
    } else {
      showSnackbar({
        title: t('queueEntryError', 'Error adding patient to the queue'),
        kind: 'error',
        subtitle: getErrorMessage(error),
      });
    }
    return false;
  }
}
