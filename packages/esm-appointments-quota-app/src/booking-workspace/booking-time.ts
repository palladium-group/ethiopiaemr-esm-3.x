import { normalizeTimeToMinutes } from '../quota/quota.helper';

const time12HourFormatRegex = /^(1[0-2]|0?[1-9]):[0-5][0-9]$/;

export function to24HourTime(time12: string, meridiem: 'AM' | 'PM'): string | null {
  if (!time12HourFormatRegex.test(time12)) {
    return null;
  }

  const [hourPart, minutePart] = time12.split(':');
  const hours12 = Number(hourPart);
  const minutes = Number(minutePart);
  const hours24 = (hours12 % 12) + (meridiem === 'PM' ? 12 : 0);

  return `${String(hours24).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function addMinutesToTime(time24: string, durationMinutes: number): string | null {
  const startMinutes = normalizeTimeToMinutes(time24);

  if (startMinutes == null || !Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    return null;
  }

  const endMinutes = startMinutes + durationMinutes;

  if (endMinutes > 24 * 60) {
    return null;
  }

  const hours = Math.floor(endMinutes / 60) % 24;
  const minutes = endMinutes % 60;

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}
