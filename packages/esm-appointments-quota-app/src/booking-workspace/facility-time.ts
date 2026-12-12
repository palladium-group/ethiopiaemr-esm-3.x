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
