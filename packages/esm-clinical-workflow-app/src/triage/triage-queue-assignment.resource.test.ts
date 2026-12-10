import { openmrsFetch, restBaseUrl, type Visit } from '@openmrs/esm-framework';
import type { QueueEntry } from '../types';
import {
  buildTriageAssignmentCountUrl,
  endActiveQueueEntriesForPatient,
  formatQueueEntriesDisplay,
  formatQueueEntryDisplay,
  queueOptionLabel,
  setAssignedQueueVisitAttribute,
} from './triage-queue-assignment.resource';

jest.mock('@openmrs/esm-framework', () => ({
  openmrsFetch: jest.fn(),
  restBaseUrl: '/openmrs/ws/rest/v1',
  useConfig: jest.fn(),
}));

const mockedOpenmrsFetch = openmrsFetch as jest.MockedFunction<typeof openmrsFetch>;
const TRIAGE_ATTRIBUTE_TYPE_UUID = 'c1f592f3-3c6e-44c9-ac2d-ddab90f705ba';
const ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID = 'b8d2e4f1-6c3a-4e9b-a1f7-5d0c8e2b9473';

describe('buildTriageAssignmentCountUrl', () => {
  it('filters today visits by triage type and assigned queue location', () => {
    const url = buildTriageAssignmentCountUrl({
      triageAttributeTypeUuid: TRIAGE_ATTRIBUTE_TYPE_UUID,
      triageId: 'pediatric',
      assignedQueueAttributeTypeUuid: ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID,
      queueLocationUuid: 'general-opd',
      fromStartDate: '2026-08-27',
    });

    expect(url).toContain(`${restBaseUrl}/ethiopiaemrcustommodule/visit?`);
    expect(url).toContain('includeInactive=true');
    expect(url).toContain('totalCount=true');
    expect(url).toContain('fromStartDate=2026-08-27');
    expect(url).toContain(`attributeType=${TRIAGE_ATTRIBUTE_TYPE_UUID}`);
    expect(url).toContain('attributeValue=pediatric');
    expect(url).toContain(`attributeType=${ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID}`);
    expect(url).toContain('attributeValue=general-opd');
    expect(url).not.toContain('location=');
    expect(url).not.toContain('limit=');
  });
});

describe('queueOptionLabel', () => {
  it('appends the assignment count', () => {
    expect(queueOptionLabel('General OPD', 5)).toBe('General OPD 5');
    expect(queueOptionLabel('Emergency', undefined)).toBe('Emergency 0');
  });
});

describe('setAssignedQueueVisitAttribute', () => {
  beforeEach(() => {
    mockedOpenmrsFetch.mockReset();
    mockedOpenmrsFetch.mockResolvedValue({ ok: true } as never);
  });

  it('adds the assigned queue location after a successful assignment', async () => {
    const visit = { uuid: 'visit-1', attributes: [] } as unknown as Visit;

    await setAssignedQueueVisitAttribute(visit, ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID, 'general-opd');

    expect(mockedOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/visit/visit-1`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          attributes: [{ attributeType: ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID, value: 'general-opd' }],
        }),
      }),
    );
  });

  it('does not post when the visit already has this queue location', async () => {
    const visit = {
      uuid: 'visit-1',
      attributes: [
        { uuid: 'attr-1', attributeType: { uuid: ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID }, value: 'general-opd' },
      ],
    } as unknown as Visit;

    await setAssignedQueueVisitAttribute(visit, ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID, 'general-opd');

    expect(mockedOpenmrsFetch).not.toHaveBeenCalled();
  });

  it('updates the existing attribute when the queue location changes', async () => {
    const visit = {
      uuid: 'visit-1',
      attributes: [
        { uuid: 'attr-1', attributeType: { uuid: ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID }, value: 'general-opd' },
      ],
    } as unknown as Visit;

    await setAssignedQueueVisitAttribute(visit, ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID, 'orthopedic');

    expect(mockedOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/visit/visit-1`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          attributes: [
            {
              uuid: 'attr-1',
              attributeType: ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID,
              value: 'orthopedic',
            },
          ],
        }),
      }),
    );
  });

  it('fetches visit attributes if not provided on the visit object', async () => {
    mockedOpenmrsFetch.mockResolvedValueOnce({
      ok: true,
      data: {
        uuid: 'visit-1',
        attributes: [
          { uuid: 'attr-old', attributeType: { uuid: ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID }, value: 'general-opd' },
        ],
      },
    } as never);

    const visit = { uuid: 'visit-1' } as unknown as Visit;

    await setAssignedQueueVisitAttribute(visit, ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID, 'orthopedic');

    expect(mockedOpenmrsFetch).toHaveBeenCalledWith(
      expect.stringContaining('/visit/visit-1?v=custom:(uuid,attributes:(uuid,value,attributeType:(uuid)))'),
    );
    expect(mockedOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/visit/visit-1`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          attributes: [
            {
              uuid: 'attr-old',
              attributeType: ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID,
              value: 'orthopedic',
            },
          ],
        }),
      }),
    );
  });
});

describe('formatQueueEntryDisplay and formatQueueEntriesDisplay', () => {
  it('formats queue name and location without duplicating location name', () => {
    expect(
      formatQueueEntryDisplay({
        uuid: 'qe-1',
        queue: { name: 'Adult OPD', location: { name: 'OPD Room 1' } },
      } as QueueEntry),
    ).toBe('Adult OPD (OPD Room 1)');

    expect(
      formatQueueEntryDisplay({
        uuid: 'qe-2',
        queue: { name: 'Emergency Triage', location: { name: 'Emergency' } },
      } as QueueEntry),
    ).toBe('Emergency Triage');
  });

  it('deduplicates and joins multiple active queue entry labels', () => {
    const label = formatQueueEntriesDisplay([
      { uuid: 'qe-1', queue: { name: 'Adult OPD', location: { name: 'OPD Room 1' } } } as QueueEntry,
      { uuid: 'qe-2', queue: { name: 'Emergency', location: { name: 'Red Room' } } } as QueueEntry,
      { uuid: 'qe-3', queue: { name: 'Adult OPD', location: { name: 'OPD Room 1' } } } as QueueEntry,
    ]);

    expect(label).toBe('Adult OPD (OPD Room 1), Emergency (Red Room)');
  });
});

describe('endActiveQueueEntriesForPatient', () => {
  beforeEach(() => {
    mockedOpenmrsFetch.mockReset();
  });

  it('returns an empty array when the patient has no active queue entries', async () => {
    mockedOpenmrsFetch.mockResolvedValueOnce({
      ok: true,
      data: { results: [] },
    } as never);

    const removed = await endActiveQueueEntriesForPatient('patient-1');

    expect(removed).toEqual([]);
    expect(mockedOpenmrsFetch).toHaveBeenCalledTimes(1);
    expect(mockedOpenmrsFetch).toHaveBeenCalledWith(expect.stringContaining('patient=patient-1&isEnded=false'));
  });

  it('ends all non-ended active queue entries and skips already-ended results', async () => {
    const activeEntry1 = {
      uuid: 'qe-1',
      startedAt: '2026-12-10T08:00:00.000Z',
      endedAt: null,
      queue: { uuid: 'q-1', name: 'Adult OPD', location: { name: 'OPD 1' } },
    } as unknown as QueueEntry;
    const activeEntry2 = {
      uuid: 'qe-2',
      startedAt: '2026-12-10T08:05:00.000Z',
      endedAt: null,
      queue: { uuid: 'q-2', name: 'Lab Queue', location: { name: 'Lab' } },
    } as unknown as QueueEntry;
    const endedEntry = {
      uuid: 'qe-3',
      startedAt: '2026-12-10T07:00:00.000Z',
      endedAt: '2026-12-10T07:30:00.000Z',
      queue: { uuid: 'q-3', name: 'Old Queue' },
    } as unknown as QueueEntry;

    mockedOpenmrsFetch
      .mockResolvedValueOnce({
        ok: true,
        data: { results: [activeEntry1, endedEntry, activeEntry2] },
      } as never)
      .mockResolvedValue({ ok: true } as never);

    const removed = await endActiveQueueEntriesForPatient('patient-1');

    expect(removed).toEqual([activeEntry1, activeEntry2]);
    expect(mockedOpenmrsFetch).toHaveBeenCalledTimes(3);
    expect(mockedOpenmrsFetch).toHaveBeenNthCalledWith(
      2,
      `${restBaseUrl}/queue-entry/qe-1`,
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ endedAt: expect.any(String) }),
      }),
    );
    expect(mockedOpenmrsFetch).toHaveBeenNthCalledWith(
      3,
      `${restBaseUrl}/queue-entry/qe-2`,
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ endedAt: expect.any(String) }),
      }),
    );
  });

  it('ignores entries that were concurrently ended by another user', async () => {
    const activeEntry = {
      uuid: 'qe-1',
      startedAt: '2026-12-10T08:00:00.000Z',
      endedAt: null,
      queue: { uuid: 'q-1', name: 'Adult OPD' },
    } as unknown as QueueEntry;

    mockedOpenmrsFetch
      .mockResolvedValueOnce({ ok: true, data: { results: [activeEntry] } } as never)
      .mockRejectedValueOnce({
        responseBody: { error: { message: 'Cannot edit a queue entry that has already ended' } },
      });

    const removed = await endActiveQueueEntriesForPatient('patient-1');

    expect(removed).toEqual([]);
  });

  it('rethrows unexpected errors so callers do not create duplicate queue entries', async () => {
    const activeEntry = {
      uuid: 'qe-1',
      startedAt: '2026-12-10T08:00:00.000Z',
      endedAt: null,
      queue: { uuid: 'q-1', name: 'Adult OPD' },
    } as unknown as QueueEntry;

    mockedOpenmrsFetch
      .mockResolvedValueOnce({ ok: true, data: { results: [activeEntry] } } as never)
      .mockRejectedValueOnce(new Error('Network failure'));

    await expect(endActiveQueueEntriesForPatient('patient-1')).rejects.toThrow('Network failure');
  });

  it('clamps endedAt to startedAt when startedAt is slightly ahead of local clock', async () => {
    const futureStart = new Date(Date.now() + 60_000).toISOString();
    const activeEntry = {
      uuid: 'qe-1',
      startedAt: futureStart,
      endedAt: null,
      queue: { uuid: 'q-1', name: 'Adult OPD' },
    } as unknown as QueueEntry;

    mockedOpenmrsFetch
      .mockResolvedValueOnce({ ok: true, data: { results: [activeEntry] } } as never)
      .mockResolvedValueOnce({ ok: true } as never);

    await endActiveQueueEntriesForPatient('patient-1');

    expect(mockedOpenmrsFetch).toHaveBeenNthCalledWith(
      2,
      `${restBaseUrl}/queue-entry/qe-1`,
      expect.objectContaining({
        method: 'POST',
        body: { endedAt: futureStart },
      }),
    );
  });
});
