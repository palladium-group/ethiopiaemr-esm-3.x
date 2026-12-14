import { type Dayjs } from 'dayjs';
import { DAYS_OF_WEEK } from '../constants';
import { normalizeTimeToMinutes } from '../quota/quota.helper';
import type { AppointmentService } from '../types';
import { facilityTimeZone } from './facility-time';

const END_OF_DAY_MINUTES = 24 * 60;

function clockMinutes(time: string | null | undefined, fallback: number): number {
  const parsed = time ? normalizeTimeToMinutes(time) : null;
  return parsed == null ? fallback : parsed;
}

function containsClock(startMinutes: number, endMinutes: number, windowStart: number, windowEnd: number): boolean {
  return startMinutes < endMinutes && startMinutes >= windowStart && endMinutes <= windowEnd;
}

/**
 * Same rule as the appointments module: a visit must sit inside a weekly block
 * for that weekday, or inside the service start and end when the service has no blocks.
 * Compared in Ethiopia wall-clock time, not the UTC server clock.
 */
export function isWithinServiceHours(service: AppointmentService, start: Dayjs, end: Dayjs, allDay = false): boolean {
  const startInFacility = start.tz(facilityTimeZone);
  const endInFacility = end.tz(facilityTimeZone);

  if (!startInFacility.isSame(endInFacility, 'day')) {
    return false;
  }

  const startMinutes = startInFacility.hour() * 60 + startInFacility.minute();
  const endMinutes = endInFacility.hour() * 60 + endInFacility.minute();
  const dayOfWeek = DAYS_OF_WEEK[startInFacility.day()];
  const blocks = (service.weeklyAvailability ?? []).filter((block) => !block.voided);

  // An all-day visit is the service's configured hours, not one weekly block.
  if (!allDay && blocks.length > 0) {
    const dayBlocks = blocks.filter((block) => block.dayOfWeek === dayOfWeek);
    return dayBlocks.some((block) =>
      containsClock(
        startMinutes,
        endMinutes,
        clockMinutes(block.startTime, 0),
        clockMinutes(block.endTime, END_OF_DAY_MINUTES),
      ),
    );
  }

  return containsClock(
    startMinutes,
    endMinutes,
    clockMinutes(service.startTime, 0),
    clockMinutes(service.endTime, END_OF_DAY_MINUTES),
  );
}
