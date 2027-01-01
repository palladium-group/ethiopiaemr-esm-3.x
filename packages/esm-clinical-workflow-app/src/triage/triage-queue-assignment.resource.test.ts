import { openmrsFetch, restBaseUrl, type Visit } from '@openmrs/esm-framework';
import type { QueueEntry } from '../types';
import {
  buildTriageAssignmentCountUrl,
  formatQueueEntriesDisplay,
  formatQueueEntryDisplay,
  getErrorMessage,
  isQueueAssignmentConflictError,
  postAtomicQueueAssignment,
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

describe('postAtomicQueueAssignment', () => {
  beforeEach(() => {
    mockedOpenmrsFetch.mockReset();
    mockedOpenmrsFetch.mockResolvedValue({
      ok: true,
      data: { queueEntry: { uuid: 'qe-new' }, removedQueueEntries: [] },
    } as never);
  });

  it('posts a single atomic queue assignment request with optional fields', async () => {
    await postAtomicQueueAssignment({
      visitUuid: 'visit-1',
      patientUuid: 'patient-1',
      queueUuid: 'queue-2',
      locationUuid: 'loc-2',
      priorityUuid: 'pri-1',
      statusUuid: 'st-1',
      sortWeight: 1,
      visitQueueNumberAttributeTypeUuid: 'attr-queue-num',
      assignedQueueVisitAttributeTypeUuid: ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID,
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
      expectedActiveQueueEntryUuids: ['qe-old-1'],
    });

    expect(mockedOpenmrsFetch).toHaveBeenCalledTimes(1);
    expect(mockedOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/ethiopiaemrcustommodule/queue-assignment`,
      expect.objectContaining({
        method: 'POST',
        body: {
          visitUuid: 'visit-1',
          patientUuid: 'patient-1',
          queueUuid: 'queue-2',
          locationUuid: 'loc-2',
          priorityUuid: 'pri-1',
          statusUuid: 'st-1',
          sortWeight: 1,
          visitQueueNumberAttributeTypeUuid: 'attr-queue-num',
          assignedQueueVisitAttributeTypeUuid: ASSIGNED_QUEUE_ATTRIBUTE_TYPE_UUID,
          idempotencyKey: '11111111-1111-4111-8111-111111111111',
          expectedActiveQueueEntryUuids: ['qe-old-1'],
        },
      }),
    );
  });

  it('forwards an empty expectedActiveQueueEntryUuids array when provided', async () => {
    await postAtomicQueueAssignment({
      visitUuid: 'visit-1',
      patientUuid: 'patient-1',
      queueUuid: 'queue-2',
      locationUuid: 'loc-2',
      priorityUuid: 'pri-1',
      statusUuid: 'st-1',
      sortWeight: 0,
      expectedActiveQueueEntryUuids: [],
    });

    expect(mockedOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/ethiopiaemrcustommodule/queue-assignment`,
      expect.objectContaining({
        method: 'POST',
        body: {
          visitUuid: 'visit-1',
          patientUuid: 'patient-1',
          queueUuid: 'queue-2',
          locationUuid: 'loc-2',
          priorityUuid: 'pri-1',
          statusUuid: 'st-1',
          sortWeight: 0,
          expectedActiveQueueEntryUuids: [],
        },
      }),
    );
  });

  it('omits optional attribute type uuids when not configured', async () => {
    await postAtomicQueueAssignment({
      visitUuid: 'visit-1',
      patientUuid: 'patient-1',
      queueUuid: 'queue-2',
      locationUuid: 'loc-2',
      priorityUuid: 'pri-1',
      statusUuid: 'st-1',
      sortWeight: 0,
    });

    expect(mockedOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/ethiopiaemrcustommodule/queue-assignment`,
      expect.objectContaining({
        method: 'POST',
        body: {
          visitUuid: 'visit-1',
          patientUuid: 'patient-1',
          queueUuid: 'queue-2',
          locationUuid: 'loc-2',
          priorityUuid: 'pri-1',
          statusUuid: 'st-1',
          sortWeight: 0,
        },
      }),
    );
  });
});

describe('getErrorMessage', () => {
  it('prefers responseBody.error.message when present', () => {
    expect(
      getErrorMessage({
        message: 'Bad Request',
        responseBody: { error: { message: 'Visit does not belong to patient' } },
      }),
    ).toBe('Visit does not belong to patient');
    expect(getErrorMessage({ message: 'Network error' })).toBe('Network error');
    expect(
      getErrorMessage({
        message: 'Service Unavailable',
        responseBody: {
          success: false,
          serviceUnavailable: true,
          message: 'CBHI eligibility service unavailable',
        },
      }),
    ).toBe('CBHI eligibility service unavailable');
  });
});

describe('isQueueAssignmentConflictError', () => {
  it('detects HTTP 409 errors on either top-level status or response.status', () => {
    expect(isQueueAssignmentConflictError({ status: 409 })).toBe(true);
    expect(isQueueAssignmentConflictError({ response: { status: 409 } })).toBe(true);
    expect(isQueueAssignmentConflictError({ status: 400 })).toBe(false);
    expect(isQueueAssignmentConflictError(new Error('Network error'))).toBe(false);
    expect(isQueueAssignmentConflictError(null)).toBe(false);
  });
});
