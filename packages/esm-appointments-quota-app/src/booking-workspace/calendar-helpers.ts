import dayjs, { type Dayjs } from 'dayjs';

export const isSameMonth = (cellDate: Dayjs, currentDate: Dayjs) => {
  return cellDate.isSame(currentDate, 'month');
};

export const monthDays = (currentDate: Dayjs) => {
  const monthStart = dayjs(currentDate).startOf('month');
  const monthEnd = dayjs(currentDate).endOf('month');
  const daysInMonth = dayjs(currentDate).daysInMonth();
  const lastMonth = dayjs(currentDate).subtract(1, 'month');
  const nextMonth = dayjs(currentDate).add(1, 'month');
  const days: Array<Dayjs> = [];

  for (let i = lastMonth.daysInMonth() - monthStart.day() + 1; i <= lastMonth.daysInMonth(); i++) {
    days.push(lastMonth.date(i));
  }

  for (let i = 1; i <= daysInMonth; i++) {
    days.push(currentDate.date(i));
  }

  const trailingDays = days.length > 30 ? 7 : 14;

  for (let i = 1; i < trailingDays - monthEnd.day(); i++) {
    days.push(nextMonth.date(i));
  }

  return days;
};
