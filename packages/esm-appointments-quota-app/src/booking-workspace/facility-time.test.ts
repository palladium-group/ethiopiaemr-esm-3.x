import dayjs from 'dayjs';
import { facilityEndOfDay, facilityInstant, facilityTimeZone, pastAppointmentIssue } from './facility-time';
import { isWithinServiceHours } from './service-availability';
import { hasProviderTimeOverlap } from './provider-overlap';
import type { AppointmentService } from '../types';

const weekdayBlocks: AppointmentService = {
  uuid: 'svc',
  name: 'Quota test',
  startTime: '08:00:00',
  endTime: '17:00:00',
  weeklyAvailability: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'].map((dayOfWeek) => ({
    dayOfWeek,
    startTime: '09:00:00',
    endTime: '12:00:00',
  })),
};

describe('facility time', () => {
  it('stores 09:00 Ethiopia as 06:00 UTC while the server clock stays UTC', () => {
    const instant = facilityInstant(new Date(2026, 11, 10), '09:00');

    expect(instant.format()).toBe('2026-12-10T09:00:00+03:00');
    expect(instant.toISOString()).toBe('2026-12-10T06:00:00.000Z');
  });
});

describe('past bookings', () => {
  const now = dayjs.tz('2026-12-09 14:00', 'YYYY-MM-DD HH:mm', facilityTimeZone);
  const yesterday = new Date(2026, 11, 8);
  const today = new Date(2026, 11, 9);

  it('rejects a previous day', () => {
    expect(pastAppointmentIssue(yesterday, '09:00', false, now)).toBe('day');
  });

  it('rejects an earlier hour today', () => {
    expect(pastAppointmentIssue(today, '09:00', false, now)).toBe('time');
  });

  it('accepts the current minute and a later hour', () => {
    expect(pastAppointmentIssue(today, '14:00', false, now)).toBeNull();
    expect(pastAppointmentIssue(today, '14:30', false, now)).toBeNull();
  });

  it('judges an all-day booking by the day', () => {
    expect(pastAppointmentIssue(yesterday, '09:00', true, now)).toBe('day');
    expect(pastAppointmentIssue(today, '09:00', true, now)).toBeNull();
  });

  it('keeps an existing appointment on its original time', () => {
    const original = facilityInstant(yesterday, '09:00').valueOf();

    expect(pastAppointmentIssue(yesterday, '09:00', false, now, original)).toBeNull();
    expect(pastAppointmentIssue(yesterday, '10:00', false, now, original)).toBe('day');
  });
});

describe('service hours on a UTC server', () => {
  it('accepts 09:00 Ethiopia inside the Thursday block', () => {
    const start = facilityInstant(new Date(2026, 11, 10), '09:00');
    const end = start.add(30, 'minute');

    expect(isWithinServiceHours(weekdayBlocks, start, end)).toBe(true);
  });

  it('rejects 08:00 even though the service day runs until 17:00', () => {
    const start = facilityInstant(new Date(2026, 11, 10), '08:00');
    const end = start.add(30, 'minute');

    expect(isWithinServiceHours(weekdayBlocks, start, end)).toBe(false);
  });

  it('rejects Saturday when only weekday blocks exist', () => {
    const start = facilityInstant(new Date(2026, 11, 12), '09:00');
    const end = start.add(30, 'minute');

    expect(isWithinServiceHours(weekdayBlocks, start, end)).toBe(false);
  });

  it('uses the service start and end when there are no weekly blocks', () => {
    const service: AppointmentService = {
      uuid: 'svc',
      name: 'Open clinic',
      startTime: '08:00:00',
      endTime: '17:00:00',
      weeklyAvailability: [],
    };
    const start = facilityInstant(new Date(2026, 11, 12), '08:00');

    expect(isWithinServiceHours(service, start, start.add(30, 'minute'))).toBe(true);
    expect(isWithinServiceHours(service, facilityInstant(new Date(2026, 11, 12), '07:30'), start)).toBe(false);
  });

  it('rejects a visit that continues past the block end', () => {
    const start = facilityInstant(new Date(2026, 11, 10), '11:45');
    const end = start.add(30, 'minute');

    expect(isWithinServiceHours(weekdayBlocks, start, end)).toBe(false);
    expect(facilityEndOfDay(new Date(2026, 11, 10)).format()).toBe('2026-12-10T23:59:59+03:00');
  });
});

describe('provider overlap', () => {
  const existingStart = Date.parse('2026-12-10T06:00:00.000Z');
  const existingEnd = Date.parse('2026-12-10T06:30:00.000Z');

  it('blocks a second booking that overlaps the provider', () => {
    const requestedStart = Date.parse('2026-12-10T06:15:00.000Z');
    const requestedEnd = Date.parse('2026-12-10T06:45:00.000Z');

    expect(
      hasProviderTimeOverlap(
        [
          {
            uuid: 'appt-1',
            status: 'Scheduled',
            startDateTime: existingStart,
            endDateTime: existingEnd,
            providers: [{ uuid: 'provider-1' }],
          },
        ],
        'provider-1',
        requestedStart,
        requestedEnd,
      ),
    ).toBe(true);
  });

  it('allows the appointment being edited and cancelled visits', () => {
    const appointments = [
      {
        uuid: 'appt-1',
        status: 'Scheduled',
        startDateTime: existingStart,
        endDateTime: existingEnd,
        providers: [{ uuid: 'provider-1' }],
      },
      {
        uuid: 'appt-2',
        status: 'Cancelled',
        startDateTime: existingStart,
        endDateTime: existingEnd,
        providers: [{ uuid: 'provider-1' }],
      },
      {
        uuid: 'appt-3',
        status: 'Scheduled',
        startDateTime: existingStart,
        endDateTime: existingEnd,
        providers: [{ uuid: 'someone-else' }],
      },
    ];

    expect(hasProviderTimeOverlap(appointments, 'provider-1', existingStart, existingEnd, 'appt-1')).toBe(false);
  });

  it('allows a later slot on the same morning', () => {
    expect(
      hasProviderTimeOverlap(
        [
          {
            uuid: 'appt-1',
            status: 'Scheduled',
            startDateTime: existingStart,
            endDateTime: existingEnd,
            providers: [{ uuid: 'provider-1' }],
          },
        ],
        'provider-1',
        Date.parse('2026-12-10T06:30:00.000Z'),
        Date.parse('2026-12-10T07:00:00.000Z'),
      ),
    ).toBe(false);
  });
});
