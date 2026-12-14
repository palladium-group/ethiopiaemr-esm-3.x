import dayjs, { type Dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import { DAYS_OF_WEEK } from '../constants';

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * Hospital clock. OpenMRS on this distro runs in UTC, and the appointments
 * module compares service hours in the JVM zone unless a location says otherwise.
 * Booking times are wall-clock times in Ethiopia, stored as real instants.
 */
export const facilityTimeZone = 'Africa/Addis_Ababa';

function calendarDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The selected calendar day and clock time as an Ethiopia instant. */
export function facilityInstant(date: Date, time24: string): Dayjs {
  return dayjs.tz(`${calendarDate(date)} ${time24}`, 'YYYY-MM-DD HH:mm', facilityTimeZone);
}

export function facilityEndOfDay(date: Date): Dayjs {
  return dayjs.tz(`${calendarDate(date)} 23:59:59`, 'YYYY-MM-DD HH:mm:ss', facilityTimeZone);
}

export function facilityStartOfDay(date: Date): Dayjs {
  return facilityInstant(date, '00:00');
}

/** Midnight at the start of the current Ethiopia day, for the date picker's earliest date. */
export function facilityToday(): Date {
  return dayjs().tz(facilityTimeZone).startOf('day').toDate();
}

export function isBeforeFacilityToday(date: Date): boolean {
  return facilityStartOfDay(date).isBefore(dayjs().tz(facilityTimeZone).startOf('day'));
}

export interface FacilityClock {
  /** A Date whose local calendar day is the Ethiopia calendar day. */
  date: Date;
  /** 12-hour clock, hh:mm. */
  time12: string;
  meridiem: 'AM' | 'PM';
}

/**
 * The Ethiopia wall clock for an instant. Saving that clock through facilityInstant
 * returns the same instant, including when the browser zone is UTC.
 */
export function facilityClockFromInstant(instant: Date | number | string): FacilityClock {
  const zoned = dayjs(instant).tz(facilityTimeZone);
  const hour24 = zoned.hour();

  return {
    date: new Date(zoned.year(), zoned.month(), zoned.date()),
    time12: `${String(hour24 % 12 || 12).padStart(2, '0')}:${String(zoned.minute()).padStart(2, '0')}`,
    meridiem: hour24 >= 12 ? 'PM' : 'AM',
  };
}

export function facilityClockNow(): FacilityClock {
  return facilityClockFromInstant(new Date());
}

/** YYYY-MM-DD from the appointments calendar, as a local calendar date. */
export function localDateFromIsoDay(isoDay: string): Date {
  const [year, month, day] = isoDay.split('-').map((part) => Number(part));
  return new Date(year, (month || 1) - 1, day || 1);
}

function clockHHmm(value: string | null | undefined, fallback: string): string {
  if (!value) {
    return fallback;
  }
  const [hour, minute] = value.split(':');
  return `${hour.padStart(2, '0')}:${(minute ?? '00').padStart(2, '0')}`;
}

interface DayAvailabilityService {
  startTime?: string | null;
  endTime?: string | null;
  weeklyAvailability?: Array<{ dayOfWeek: string; startTime: string; endTime: string; voided?: boolean }>;
}

function minutesToClock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function clockToMinutes(value: string): number {
  const [hour, minute] = value.split(':');
  return Number(hour) * 60 + Number(minute || 0);
}

/**
 * Hours the service is open on this calendar day.
 * Weekly blocks win over the service start and end. A day with no block is closed.
 */
export function dayAvailabilityClock(
  date: Date,
  service: DayAvailabilityService | null | undefined,
): { start: string; end: string } | null {
  const blocks = (service?.weeklyAvailability ?? []).filter((block) => !block.voided);
  if (blocks.length === 0) {
    return {
      start: clockHHmm(service?.startTime, '00:00'),
      end: clockHHmm(service?.endTime, '23:59'),
    };
  }

  const dayBlocks = blocks.filter((block) => block.dayOfWeek === DAYS_OF_WEEK[date.getDay()]);
  if (dayBlocks.length === 0) {
    return null;
  }

  return {
    start: minutesToClock(Math.min(...dayBlocks.map((block) => clockToMinutes(block.startTime)))),
    end: minutesToClock(Math.max(...dayBlocks.map((block) => clockToMinutes(block.endTime)))),
  };
}

/** The open hours on a calendar day. A closed day is a zero-length window so the hours check fails. */
export function allDayBounds(
  date: Date,
  service: DayAvailabilityService | null | undefined,
): { start: Dayjs; end: Dayjs } {
  const window = dayAvailabilityClock(date, service);
  if (!window) {
    const closed = facilityInstant(date, '00:00');
    return { start: closed, end: closed };
  }

  return {
    start: facilityInstant(date, window.start),
    end: facilityInstant(date, window.end),
  };
}

/** True when the stored visit is that day's open hours, the service day, or a legacy booking through 23:59. */
export function storedAppointmentIsAllDay(
  startMs: number,
  endMs: number,
  service: DayAvailabilityService | null | undefined,
): boolean {
  const startClock = facilityClockFromInstant(startMs);
  const bounds = allDayBounds(startClock.date, service);
  const serviceDay = {
    start: facilityInstant(startClock.date, clockHHmm(service?.startTime, '00:00')),
    end: facilityInstant(startClock.date, clockHHmm(service?.endTime, '23:59')),
  };
  const matches = (start: Dayjs, end: Dayjs) =>
    dayjs(startMs).isSame(start, 'minute') && dayjs(endMs).isSame(end, 'minute');
  if (matches(bounds.start, bounds.end) || matches(serviceDay.start, serviceDay.end)) {
    return true;
  }

  const endClock = facilityClockFromInstant(endMs);
  return endClock.time12 === '11:59' && endClock.meridiem === 'PM';
}

export type PastAppointmentIssue = 'day' | 'time';

/**
 * Hospitals asked to stop booking into a day or hour that has already passed.
 * An unchanged start time on an appointment being edited is left alone.
 * An all-day booking is judged by the calendar day.
 */
export function pastAppointmentIssue(
  startDate: Date,
  time24: string,
  allDay: boolean,
  now: Dayjs = dayjs(),
  originalStartMs?: number,
): PastAppointmentIssue | null {
  const facilityNow = now.tz(facilityTimeZone);
  const appointmentDay = facilityStartOfDay(startDate);

  if (allDay) {
    const originalDay = originalStartMs == null ? null : dayjs(originalStartMs).tz(facilityTimeZone).startOf('day');
    if (originalDay?.isSame(appointmentDay)) {
      return null;
    }
    return appointmentDay.isBefore(facilityNow.startOf('day')) ? 'day' : null;
  }

  const start = facilityInstant(startDate, time24);
  if (originalStartMs != null && start.isSame(dayjs(originalStartMs), 'minute')) {
    return null;
  }
  if (!start.isBefore(facilityNow, 'minute')) {
    return null;
  }

  return appointmentDay.isBefore(facilityNow.startOf('day')) ? 'day' : 'time';
}
