import { type Dayjs } from 'dayjs';
import { facilityTimeZone } from './facility-time';
import { hasProviderTimeOverlap, type ProviderAppointmentSlot } from './provider-overlap';

const JAVA_DAY: Record<string, number> = {
  SUNDAY: 1,
  MONDAY: 2,
  TUESDAY: 3,
  WEDNESDAY: 4,
  THURSDAY: 5,
  FRIDAY: 6,
  SATURDAY: 7,
};

/** A daily series longer than this is refused instead of saved with unchecked dates. */
export const maxDailyOccurrences = 366;

/** A weekly series longer than this many cycles is refused instead of saved with unchecked dates. */
export const maxWeeklyCycles = 60;

export interface Occurrence {
  start: Dayjs;
  end: Dayjs;
}

export type RecurringSeries = { ok: true; occurrences: Array<Occurrence> } | { ok: false; reason: 'too-long' };

function addFacilityDays(instant: Dayjs, days: number): Dayjs {
  return instant.tz(facilityTimeZone).add(days, 'day');
}

/**
 * The dates Bahmni will create from a daily or weekly pattern.
 * The end instant is inclusive. Weekly days use Java's Sunday = 1 codes.
 */
export function recurringOccurrences(input: {
  start: Dayjs;
  end: Dayjs;
  patternEnd: Dayjs;
  type: 'DAY' | 'WEEK';
  period: number;
  daysOfWeek?: Array<string>;
}): RecurringSeries {
  const period = input.period > 0 ? input.period : 1;
  if (input.type === 'WEEK') {
    return weeklyOccurrences(input.start, input.end, input.patternEnd, period, input.daysOfWeek ?? []);
  }
  return dailyOccurrences(input.start, input.end, input.patternEnd, period);
}

function dailyOccurrences(start: Dayjs, end: Dayjs, patternEnd: Dayjs, period: number): RecurringSeries {
  const length = end.diff(start);
  const occurrences: Array<Occurrence> = [];
  let cursor = start;
  while (!cursor.isAfter(patternEnd)) {
    if (occurrences.length >= maxDailyOccurrences) {
      return { ok: false, reason: 'too-long' };
    }
    occurrences.push({ start: cursor, end: cursor.add(length, 'millisecond') });
    cursor = addFacilityDays(cursor, period);
  }
  return { ok: true, occurrences };
}

function weeklyOccurrences(
  start: Dayjs,
  end: Dayjs,
  patternEnd: Dayjs,
  period: number,
  daysOfWeek: Array<string>,
): RecurringSeries {
  const selected = daysOfWeek
    .map((day) => JAVA_DAY[day.toUpperCase()])
    .filter((day): day is number => day != null)
    .sort((left, right) => left - right);
  if (selected.length === 0) {
    return dailyOccurrences(start, end, start, 1);
  }

  const length = end.diff(start);
  const occurrences: Array<Occurrence> = [];
  let weekCursor = start;
  let weeks = 0;
  while (!weekCursor.isAfter(patternEnd)) {
    if (weeks >= maxWeeklyCycles) {
      return { ok: false, reason: 'too-long' };
    }
    const startDay = weekCursor.tz(facilityTimeZone).day() + 1;
    selected.forEach((dayCode) => {
      let daysToAdd = dayCode - startDay;
      if (dayCode < startDay) {
        daysToAdd += 7;
      }
      const occurrenceStart = addFacilityDays(weekCursor, daysToAdd);
      if (!occurrenceStart.isAfter(patternEnd)) {
        occurrences.push({ start: occurrenceStart, end: occurrenceStart.add(length, 'millisecond') });
      }
    });
    weekCursor = addFacilityDays(weekCursor, 7 * period);
    weeks += 1;
  }

  return {
    ok: true,
    occurrences: occurrences.sort((left, right) => left.start.valueOf() - right.start.valueOf()),
  };
}

/** The first generated visit whose time overlaps another active appointment for this provider. */
export function firstProviderOverlap(
  appointments: Array<ProviderAppointmentSlot>,
  providerUuid: string,
  occurrences: Array<Occurrence>,
  ignoreAppointmentUuid?: string,
): Occurrence | null {
  return (
    occurrences.find((occurrence) =>
      hasProviderTimeOverlap(
        appointments,
        providerUuid,
        occurrence.start.valueOf(),
        occurrence.end.valueOf(),
        ignoreAppointmentUuid,
      ),
    ) ?? null
  );
}
