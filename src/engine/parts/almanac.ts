/** The calendar as a wheel with 48 months knows it: every fourth year has a 29th of February. */
export interface Day {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July'].concat([
  ...['August', 'September', 'October', 'November', 'December'],
]);
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** The years in which the 48 months agree with the calendar that we use: 1900 and 2100 have no leap day. */
export const YEARS = { from: 1901, to: 2099 };

const LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const FOUR = 1461;

export const lengthOf = (year: number, month: number) =>
  month === 2 && year % 4 === 0 ? 29 : (LENGTHS[month - 1] ?? 31);

/** Days since the first of January 2000. */
export function dayNumber({ year, month, day }: Day): number {
  const four = Math.floor((year - 2000) / 4);
  let n = four * FOUR + Math.min(day, lengthOf(year, month)) - 1;
  for (let y = 2000 + four * 4; y < year; y++) n += y % 4 === 0 ? 366 : 365;
  for (let m = 1; m < month; m++) n += lengthOf(year, m);
  return n;
}

export function dayAt(number: number): Day {
  const four = Math.floor(number / FOUR);
  let left = number - four * FOUR;
  let year = 2000 + four * 4;
  for (; left >= (year % 4 === 0 ? 366 : 365); year++) left -= year % 4 === 0 ? 366 : 365;
  let month = 1;
  for (; left >= lengthOf(year, month); month++) left -= lengthOf(year, month);
  return { year, month, day: left + 1 };
}

/** Monday is 0. The first of January 2000 was a Saturday. */
export const weekdayOf = (number: number) => (((number + 5) % 7) + 7) % 7;

export const inWords = (number: number) => {
  const { year, month, day } = dayAt(number);
  return `${WEEKDAYS[weekdayOf(number)]} ${day} ${MONTHS[month - 1]} ${year}`;
};
