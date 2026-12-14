import { addMinutesToTime, to24HourTime } from './booking-time';

describe('booking time', () => {
  it('converts a 12-hour time to 24-hour', () => {
    expect(to24HourTime('9:05', 'AM')).toBe('09:05');
    expect(to24HourTime('12:00', 'AM')).toBe('00:00');
    expect(to24HourTime('12:30', 'PM')).toBe('12:30');
    expect(to24HourTime('1:15', 'PM')).toBe('13:15');
  });

  it('rejects an incomplete time', () => {
    expect(to24HourTime('9', 'AM')).toBeNull();
  });

  it('adds a duration without crossing into the next day', () => {
    expect(addMinutesToTime('09:00', 30)).toBe('09:30');
    expect(addMinutesToTime('23:30', 60)).toBeNull();
  });
});
