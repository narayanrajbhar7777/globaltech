import { ApiError } from './http';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Rounds to 2 decimals, avoiding binary float drift (e.g. 8.005 -> 8.01). */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** "HH:mm" -> minutes since midnight. */
export function timeToMinutes(time: string): number {
  const match = TIME_RE.exec(time);
  if (!match) throw ApiError.badRequest(`Invalid time "${time}", expected HH:mm`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Total paid hours for one shift.
 * An end time earlier than the start time is treated as an overnight shift.
 * Never returns a negative number — an oversized lunch break simply zeroes the day.
 */
export function computeWorkingHours(startTime: string, endTime: string, lunchHours = 0): number {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  const span = end >= start ? end - start : end + 24 * 60 - start;
  const hours = span / 60 - (Number.isFinite(lunchHours) ? lunchHours : 0);
  return round2(Math.max(0, hours));
}

/**
 * "YYYY-MM-DD" -> Date pinned to UTC midnight.
 * Every attendance/salary date is stored this way so the unique constraint on
 * [employeeId, date] stays stable regardless of the server's timezone.
 */
export function parseDateOnly(value: string): Date {
  if (!DATE_RE.test(value)) throw ApiError.badRequest(`Invalid date "${value}", expected YYYY-MM-DD`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw ApiError.badRequest(`Invalid date "${value}"`);
  return date;
}

/** Date -> "YYYY-MM-DD" using UTC parts. */
export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Half-open [start, end) UTC range covering a calendar month. */
export function monthRange(month: number, year: number): { start: Date; end: Date } {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw ApiError.badRequest('month must be an integer between 1 and 12');
  }
  if (!Number.isInteger(year) || year < 1970 || year > 9999) {
    throw ApiError.badRequest('year must be a valid 4 digit year');
  }
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(month === 12 ? year + 1 : year, month === 12 ? 0 : month, 1));
  return { start, end };
}

/** Number of days in the given month. */
export function daysInMonth(month: number, year: number): number {
  return new Date(Date.UTC(month === 12 ? year + 1 : year, month === 12 ? 0 : month, 0)).getUTCDate();
}
