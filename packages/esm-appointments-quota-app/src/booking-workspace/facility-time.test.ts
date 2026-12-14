import dayjs from 'dayjs';
import { to24HourTime } from './booking-time';
import { resolveBookingWindow } from './booking-window';
import {
  facilityClockFromInstant,
  facilityEndOfDay,
  facilityInstant,
  facilityTimeZone,
  pastAppointmentIssue,
  storedAppointmentIsAllDay,
} from './facility-time';
import { isWithinServiceHours } from './service-availability';
import { hasProviderTimeOverlap } from './provider-overlap';
import { firstProviderOverlap, recurringOccurrences } from './recurring-dates';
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

describe('editing in a UTC browser', () => {
  it('keeps a 09:00 Addis visit at 09:00 when the form is saved unchanged', () => {
    const stored = '2026-12-10T06:00:00.000Z';
    const clock = facilityClockFromInstant(stored);
    const time24 = to24HourTime(clock.time12, clock.meridiem);

    expect(clock.time12).toBe('09:00');
    expect(clock.meridiem).toBe('AM');
    expect(clock.date.getFullYear()).toBe(2026);
    expect(clock.date.getMonth()).toBe(11);
    expect(clock.date.getDate()).toBe(10);
    expect(facilityInstant(clock.date, time24 ?? '').toISOString()).toBe(stored);
  });

  it('keeps a 01:00 Addis visit on the Addis day when UTC is still the previous day', () => {
    const stored = '2026-12-09T22:00:00.000Z';
    const clock = facilityClockFromInstant(stored);
    const time24 = to24HourTime(clock.time12, clock.meridiem);

    expect(clock.date.getDate()).toBe(10);
    expect(clock.time12).toBe('01:00');
    expect(clock.meridiem).toBe('AM');
    expect(facilityInstant(clock.date, time24 ?? '').toISOString()).toBe(stored);
  });
});

describe('all-day service hours', () => {
  const hoursService: AppointmentService = {
    ...weekdayBlocks,
    startTime: '08:00:00',
    endTime: '17:00:00',
  };
  const date = new Date(2026, 11, 10);

  it('creates an all-day visit as that weekday’s 09:00–12:00 availability', () => {
    const created = resolveBookingWindow({
      date,
      time24: '09:00',
      durationMinutes: 30,
      allDay: true,
      service: hoursService,
    });

    expect(created.start.format()).toBe('2026-12-10T09:00:00+03:00');
    expect(created.end.format()).toBe('2026-12-10T12:00:00+03:00');
    expect(isWithinServiceHours(hoursService, created.start, created.end)).toBe(true);
  });

  it('rejects an all-day booking on a closed day', () => {
    const saturday = new Date(2026, 11, 12);
    const created = resolveBookingWindow({
      date: saturday,
      time24: '09:00',
      durationMinutes: 30,
      allDay: true,
      service: hoursService,
    });

    expect(isWithinServiceHours(hoursService, created.start, created.end)).toBe(false);
  });

  it('recognises that window again when the visit is edited', () => {
    const created = resolveBookingWindow({
      date,
      time24: '09:00',
      durationMinutes: 30,
      allDay: true,
      service: hoursService,
    });

    expect(storedAppointmentIsAllDay(created.start.valueOf(), created.end.valueOf(), hoursService)).toBe(true);
    const edited = resolveBookingWindow({
      date: facilityClockFromInstant(created.start.valueOf()).date,
      time24: '09:00',
      durationMinutes: 30,
      allDay: true,
      service: hoursService,
    });
    expect(edited.start.toISOString()).toBe(created.start.toISOString());
    expect(edited.end.toISOString()).toBe(created.end.toISOString());
  });
});

describe('recurring provider conflicts', () => {
  it('rejects the series when a later day overlaps the provider', () => {
    const start = facilityInstant(new Date(2026, 11, 10), '09:00');
    const end = start.add(30, 'minute');
    const series = recurringOccurrences({
      start,
      end,
      patternEnd: facilityEndOfDay(new Date(2026, 11, 12)),
      type: 'DAY',
      period: 1,
    });
    const occurrences = series.ok ? series.occurrences : [];
    const clash = firstProviderOverlap(
      [
        {
          uuid: 'later',
          status: 'Scheduled',
          startDateTime: facilityInstant(new Date(2026, 11, 11), '09:00').valueOf(),
          endDateTime: facilityInstant(new Date(2026, 11, 11), '09:30').valueOf(),
          providers: [{ uuid: 'provider-1' }],
        },
      ],
      'provider-1',
      occurrences,
    );

    expect(occurrences).toHaveLength(3);
    expect(clash?.start.toISOString()).toBe('2026-12-11T06:00:00.000Z');
  });

  it('allows the series when the provider is free on every generated day', () => {
    const start = facilityInstant(new Date(2026, 11, 10), '09:00');
    const series = recurringOccurrences({
      start,
      end: start.add(30, 'minute'),
      patternEnd: facilityEndOfDay(new Date(2026, 11, 17)),
      type: 'WEEK',
      period: 1,
      daysOfWeek: ['THURSDAY'],
    });
    const occurrences = series.ok ? series.occurrences : [];

    expect(occurrences.map((occurrence) => occurrence.start.format('YYYY-MM-DD'))).toEqual([
      '2026-12-10',
      '2026-12-17',
    ]);
    expect(firstProviderOverlap([], 'provider-1', occurrences)).toBeNull();
  });

  it('refuses a series that continues past the dates that can be checked', () => {
    const start = facilityInstant(new Date(2026, 0, 1), '09:00');
    const series = recurringOccurrences({
      start,
      end: start.add(30, 'minute'),
      patternEnd: facilityEndOfDay(new Date(2027, 5, 1)),
      type: 'DAY',
      period: 1,
    });

    expect(series.ok).toBe(false);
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
