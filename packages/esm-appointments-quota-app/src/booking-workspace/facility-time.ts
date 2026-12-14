import dayjs, { type Dayjs } from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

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

/** The service's configured hours on a calendar day. Missing bounds cover the whole day. */
export function allDayBounds(
  date: Date,
  service: { startTime?: string | null; endTime?: string | null } | null | undefined,
): { start: Dayjs; end: Dayjs } {
  return {
    start: facilityInstant(date, clockHHmm(service?.startTime, '00:00')),
    end: facilityInstant(date, clockHHmm(service?.endTime, '23:59')),
  };
}

/** True when the stored visit is the service day, or a legacy booking through 23:59. */
export function storedAppointmentIsAllDay(
  startMs: number,
  endMs: number,
  service: { startTime?: string | null; endTime?: string | null } | null | undefined,
): boolean {
  const startClock = facilityClockFromInstant(startMs);
  const bounds = allDayBounds(startClock.date, service);
  if (dayjs(startMs).isSame(bounds.start, 'minute') && dayjs(endMs).isSame(bounds.end, 'minute')) {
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
