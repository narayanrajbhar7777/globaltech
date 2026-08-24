/** Formatting helpers shared by every table and card in the app. */

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

const compactCurrency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function formatMoney(value: number | null | undefined): string {
  return currency.format(Number(value ?? 0));
}

export function formatMoneyCompact(value: number | null | undefined): string {
  return compactCurrency.format(Number(value ?? 0));
}

export function formatHours(value: number | null | undefined): string {
  const hours = Number(value ?? 0);
  return `${hours.toFixed(2).replace(/\.00$/, '')} h`;
}

/** ISO / Date -> "24 Aug 2026". */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** ISO / Date -> "24 Aug 2026, 14:30". */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return `${formatDate(date)}, ${date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  })}`;
}

/** Date -> "YYYY-MM-DD" (UTC), the format every API date parameter expects. */
export function toDateInput(value: string | Date = new Date()): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** Date -> "YYYY-MM-DDTHH:mm" for `<input type="datetime-local">`, in local time. */
export function toDateTimeInput(value: string | Date = new Date()): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function monthLabel(month: number): string {
  return MONTHS[month - 1] ?? String(month);
}

/**
 * Gross shift length in hours: end − start, treating an end before the start as
 * an overnight shift. Lunch is NOT deducted here.
 */
export function computeSpanHours(startTime: string, endTime: string): number {
  const timeRe = /^([01]\d|2[0-3]):([0-5]\d)$/;
  if (!timeRe.test(startTime) || !timeRe.test(endTime)) return 0;
  const [startH, startM] = startTime.split(':').map(Number);
  const [endH, endM] = endTime.split(':').map(Number);
  const start = startH * 60 + startM;
  const end = endH * 60 + endM;
  const span = end >= start ? end - start : end + 24 * 60 - start;
  return Math.round((span / 60 + Number.EPSILON) * 100) / 100;
}

/**
 * Payable hours — mirrors the backend's shift maths so the row updates as the
 * user types: (end − start) − lunch, never negative.
 */
export function computeWorkingHours(startTime: string, endTime: string, lunchHours: number): number {
  const span = computeSpanHours(startTime, endTime);
  if (span === 0) return 0;
  const hours = span - (Number.isFinite(lunchHours) ? lunchHours : 0);
  return Math.max(0, Math.round((hours + Number.EPSILON) * 100) / 100);
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}
