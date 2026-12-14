import { type Dayjs } from 'dayjs';
import { allDayBounds, facilityInstant } from './facility-time';

export interface BookingWindow {
  start: Dayjs;
  end: Dayjs;
}

/**
 * Timed visits start at the selected clock and last for the duration.
 * All-day visits use the hours configured for that weekday.
 */
export function resolveBookingWindow(input: {
  date: Date;
  time24: string;
  durationMinutes: number;
  allDay: boolean;
  service?: {
    startTime?: string | null;
    endTime?: string | null;
    weeklyAvailability?: Array<{ dayOfWeek: string; startTime: string; endTime: string; voided?: boolean }>;
  } | null;
}): BookingWindow {
  if (input.allDay) {
    return allDayBounds(input.date, input.service);
  }

  const start = facilityInstant(input.date, input.time24);
  return { start, end: start.add(input.durationMinutes, 'minute') };
}
