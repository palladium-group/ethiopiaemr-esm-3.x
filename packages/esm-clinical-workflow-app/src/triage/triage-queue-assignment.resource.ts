import { useEffect, useMemo } from 'react';
import dayjs from 'dayjs';
import useSWR from 'swr';
import { openmrsFetch, restBaseUrl, useConfig, type FetchResponse, type Visit } from '@openmrs/esm-framework';
import type { ClinicalWorkflowConfig } from '../config-schema';
import type { QueueEntry } from '../types';

const DUPLICATE_QUEUE_ENTRY_ERROR_CODE = '[queue.entry.duplicate.patient]';
const TRIAGE_VISIT_UUID_REPRESENTATION = 'custom:(uuid)';
const ACTIVE_QUEUE_ENTRY_REPRESENTATION =
  'custom:(uuid,startedAt,endedAt,queue:(uuid,name,display,location:(uuid,name,display)))';

type VisitAttributeLike = {
  uuid?: string;
  value?: unknown;
  attributeType?: {
    uuid?: string;
  };
};

export function buildTriageAssignmentCountUrl({
  triageAttributeTypeUuid,
  triageId,
  assignedQueueAttributeTypeUuid,
  queueLocationUuid,
  fromStartDate,
}: {
  triageAttributeTypeUuid: string;
  triageId: string;
  assignedQueueAttributeTypeUuid: string;
  queueLocationUuid: string;
  fromStartDate: string;
}): string {
  const urlSearchParams = new URLSearchParams();
  urlSearchParams.append('includeInactive', 'true');
  urlSearchParams.append('totalCount', 'true');
  urlSearchParams.append('fromStartDate', fromStartDate);
  urlSearchParams.append('attributeType', triageAttributeTypeUuid);
  urlSearchParams.append('attributeValue', triageId);
  urlSearchParams.append('attributeType', assignedQueueAttributeTypeUuid);
  urlSearchParams.append('attributeValue', queueLocationUuid);

  return `${restBaseUrl}/ethiopiaemrcustommodule/visit?v=${TRIAGE_VISIT_UUID_REPRESENTATION}&${urlSearchParams.toString()}`;
}

export function queueOptionLabel(name: string, count: number | undefined): string {
  return `${name} ${count ?? 0}`;
}

export async function fetchTriageAssignmentCountsByLocation(
  urlsByLocationUuid: Record<string, string>,
): Promise<Record<string, number>> {
  const entries = await Promise.all(
    Object.entries(urlsByLocationUuid).map(async ([locationUuid, url]) => {
      const response = await openmrsFetch<{ totalCount?: number }>(url);
      return [locationUuid, response.data?.totalCount ?? 0] as const;
    }),
  );

  return Object.fromEntries(entries);
}

export function useTriageAssignmentCounts(triageId: string | undefined, queueLocationUuids: string[]) {
  const { triageVisitAttributeTypeUuid, assignedQueueVisitAttributeTypeUuid } = useConfig<ClinicalWorkflowConfig>();
  const fromStartDate = dayjs().startOf('day').toISOString();

  const urlsByLocationUuid = useMemo(() => {
    if (
      !triageId ||
      !triageVisitAttributeTypeUuid ||
      !assignedQueueVisitAttributeTypeUuid ||
      !queueLocationUuids.length
    ) {
      return {};
    }

    return Object.fromEntries(
      queueLocationUuids.map((queueLocationUuid) => [
        queueLocationUuid,
        buildTriageAssignmentCountUrl({
          triageAttributeTypeUuid: triageVisitAttributeTypeUuid,
          triageId,
          assignedQueueAttributeTypeUuid: assignedQueueVisitAttributeTypeUuid,
          queueLocationUuid,
          fromStartDate,
        }),
      ]),
    );
  }, [assignedQueueVisitAttributeTypeUuid, fromStartDate, queueLocationUuids, triageId, triageVisitAttributeTypeUuid]);

  const swrKey = Object.keys(urlsByLocationUuid).length ? ['triage-assignment-counts', urlsByLocationUuid] : null;

  const { data, isLoading } = useSWR(swrKey, ([, urls]: [string, Record<string, string>]) =>
    fetchTriageAssignmentCountsByLocation(urls),
  );

  return {
    byLocationUuid: data ?? {},
    isLoading: Boolean(swrKey) && isLoading,
  };
}

export async function setAssignedQueueVisitAttribute(
  visit: Visit | { uuid: string; attributes?: Array<unknown> },
  attributeTypeUuid: string,
  queueLocationUuid: string,
) {
  if (!visit?.uuid || !attributeTypeUuid || !queueLocationUuid) {
    return;
  }

  let attributes = visit.attributes as VisitAttributeLike[] | undefined;
  if (!attributes) {
    const response = await openmrsFetch<Visit>(
      `${restBaseUrl}/visit/${visit.uuid}?v=custom:(uuid,attributes:(uuid,value,attributeType:(uuid)))`,
    ).catch(() => null);
    attributes = response?.data?.attributes as VisitAttributeLike[] | undefined;
  }

  const existing = attributes?.find((attr) => attr.attributeType?.uuid === attributeTypeUuid);
  const existingValue = existing?.value == null ? undefined : String(existing.value);
  if (existingValue === queueLocationUuid) {
    return;
  }

  await openmrsFetch(`${restBaseUrl}/visit/${visit.uuid}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      attributes: [
        {
          ...(existing?.uuid ? { uuid: existing.uuid } : {}),
          attributeType: attributeTypeUuid,
          value: queueLocationUuid,
        },
      ],
    }),
  });
}

export function getErrorMessage(error: unknown) {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const withBody = error as {
    message?: string;
    responseBody?: { error?: { message?: string }; message?: string };
  };
  return withBody.responseBody?.error?.message || withBody.responseBody?.message || withBody.message;
}

export function isDuplicateQueueEntryError(error: unknown) {
  return (getErrorMessage(error) ?? '').includes(DUPLICATE_QUEUE_ENTRY_ERROR_CODE);
}

export function isQueueAssignmentConflictError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const withStatus = error as { status?: number; response?: { status?: number } };
  return withStatus.status === 409 || withStatus.response?.status === 409;
}

export function formatQueueLabel(queueName?: string | null, locationName?: string | null): string | null {
  if (queueName && locationName) {
    return queueName.toLowerCase().includes(locationName.toLowerCase()) ? queueName : `${queueName} (${locationName})`;
  }
  return queueName || locationName || null;
}

export function formatQueueEntryDisplay(entry: QueueEntry): string | null {
  return formatQueueLabel(
    entry?.queue?.name || entry?.queue?.display,
    entry?.queue?.location?.name || entry?.queue?.location?.display,
  );
}

export function formatQueueEntriesDisplay(entries: QueueEntry[]): string | null {
  const labels = Array.from(
    new Set(entries.map(formatQueueEntryDisplay).filter((label): label is string => Boolean(label))),
  );
  return labels.length ? labels.join(', ') : null;
}

function getActiveQueueEntriesUrl(patientUuid: string): string {
  return `${restBaseUrl}/queue-entry?v=${encodeURIComponent(
    ACTIVE_QUEUE_ENTRY_REPRESENTATION,
  )}&patient=${patientUuid}&isEnded=false`;
}

export function useActivePatientQueueEntries(patientUuid?: string) {
  const url = patientUuid ? getActiveQueueEntriesUrl(patientUuid) : null;
  const { data, isLoading, mutate } = useSWR<FetchResponse<{ results: QueueEntry[] }>>(url, openmrsFetch);

  useEffect(() => {
    const handleQueueUpdate = () => mutate();
    window.addEventListener('queue-entry-updated', handleQueueUpdate);
    return () => window.removeEventListener('queue-entry-updated', handleQueueUpdate);
  }, [mutate]);

  const activeQueueEntries = data?.data?.results?.filter((entry) => !entry.endedAt) ?? [];

  return {
    activeQueueEntries,
    activeQueueDisplay: formatQueueEntriesDisplay(activeQueueEntries),
    isLoading: Boolean(url) && isLoading,
  };
}

interface AtomicQueueAssignmentParams {
  visitUuid: string;
  patientUuid: string;
  queueUuid: string;
  locationUuid: string;
  priorityUuid: string;
  statusUuid: string;
  sortWeight: number;
  visitQueueNumberAttributeTypeUuid?: string;
  assignedQueueVisitAttributeTypeUuid?: string;
  idempotencyKey?: string;
  expectedActiveQueueEntryUuids?: string[];
}

interface AtomicQueueAssignmentResponse {
  queueEntry: QueueEntry;
  removedQueueEntries: QueueEntry[];
}

export function postAtomicQueueAssignment({
  visitQueueNumberAttributeTypeUuid,
  assignedQueueVisitAttributeTypeUuid,
  idempotencyKey,
  expectedActiveQueueEntryUuids,
  ...required
}: AtomicQueueAssignmentParams) {
  return openmrsFetch<AtomicQueueAssignmentResponse>(`${restBaseUrl}/ethiopiaemrcustommodule/queue-assignment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      ...required,
      ...(visitQueueNumberAttributeTypeUuid ? { visitQueueNumberAttributeTypeUuid } : {}),
      ...(assignedQueueVisitAttributeTypeUuid ? { assignedQueueVisitAttributeTypeUuid } : {}),
      ...(idempotencyKey ? { idempotencyKey } : {}),
      ...(expectedActiveQueueEntryUuids !== undefined ? { expectedActiveQueueEntryUuids } : {}),
    },
  });
}

export async function postQueueEntry(
  visitUuid: string,
  queueUuid: string,
  patientUuid: string,
  priority: string,
  status: string,
  sortWeight: number,
  locationUuid: string,
  visitQueueNumberAttributeUuid?: string,
) {
  if (visitQueueNumberAttributeUuid) {
    await openmrsFetch(
      `${restBaseUrl}/queue-entry-number?location=${locationUuid}&queue=${queueUuid}&visit=${visitUuid}&visitAttributeType=${visitQueueNumberAttributeUuid}`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      },
    );
  }

  return openmrsFetch(`${restBaseUrl}/visit-queue-entry`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: {
      visit: { uuid: visitUuid },
      queueEntry: {
        status: { uuid: status },
        priority: { uuid: priority },
        queue: { uuid: queueUuid },
        patient: { uuid: patientUuid },
        startedAt: new Date(),
        sortWeight,
      },
    },
  });
}
