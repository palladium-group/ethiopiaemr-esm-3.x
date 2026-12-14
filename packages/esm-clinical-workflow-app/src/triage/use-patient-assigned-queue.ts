import { useMemo } from 'react';
import { useConfig, useSession, type Visit } from '@openmrs/esm-framework';
import type { ClinicalWorkflowConfig } from '../config-schema';
import { useQueueLocations } from '../queue-room/queue-entries.resource';
import { formatQueueLabel, useActivePatientQueueEntries } from './triage-queue-assignment.resource';
import type { QueueEntry } from '../types';

export interface AssignedQueueInfo {
  displayQueue: string | null;
  isLoading: boolean;
}

export function usePatientAssignedQueue(
  patientUuid: string | undefined,
  activeVisit: Visit | null | undefined,
): AssignedQueueInfo {
  const config = useConfig<ClinicalWorkflowConfig>();
  const { queueLocations, isLoading: isLoadingQueueLocations } = useQueueLocations(config?.queueLocationTagName);
  const { sessionLocation } = useSession();
  const { activeQueueEntries, isLoading: isLoadingQueueEntry } = useActivePatientQueueEntries(
    activeVisit ? patientUuid : undefined,
  );

  const sessionLocationName = (sessionLocation as any)?.display || (sessionLocation as any)?.name;

  const activeQueueEntry = activeQueueEntries.reduce<QueueEntry | null>(
    (latest, curr) => (!latest || curr.startedAt > latest.startedAt ? curr : latest),
    null,
  );

  const assignedLocationFromVisit = useMemo(() => {
    const attr = (
      activeVisit?.attributes as Array<{ attributeType?: { uuid?: string }; value?: unknown }> | undefined
    )?.find((a) => a.attributeType?.uuid === config?.assignedQueueVisitAttributeTypeUuid);
    if (!attr?.value) {
      return null;
    }
    const locUuid = String(attr.value);
    return (
      queueLocations?.find((loc) => loc.id === locUuid)?.name ||
      (locUuid === sessionLocation?.uuid ? sessionLocationName : locUuid)
    );
  }, [
    activeVisit?.attributes,
    config?.assignedQueueVisitAttributeTypeUuid,
    queueLocations,
    sessionLocation?.uuid,
    sessionLocationName,
  ]);

  const queueName = activeQueueEntry?.queue?.name || activeQueueEntry?.queue?.display;
  const queueLocationName = activeQueueEntry?.queue?.location?.name || activeQueueEntry?.queue?.location?.display;

  return {
    displayQueue: formatQueueLabel(queueName, queueLocationName || assignedLocationFromVisit),
    isLoading: isLoadingQueueEntry || isLoadingQueueLocations,
  };
}
