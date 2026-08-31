import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MONTHS } from '@/lib/format';
import { cn } from '@/lib/utils';

export type PeriodScope = 'day' | 'month' | 'year';

/** A single date, a whole calendar month, or a whole calendar year. */
export interface Period {
  scope: PeriodScope;
  day: number;
  month: number;
  year: number;
}

/** Sentinels for the "whole period" entries at the top of each dropdown. */
const WHOLE_MONTH = 'all';
const WHOLE_YEAR = 'all';

export function currentPeriod(scope: PeriodScope = 'month'): Period {
  const now = new Date();
  return { scope, day: now.getDate(), month: now.getMonth() + 1, year: now.getFullYear() };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** "25 Aug 2026", "Aug 2026" or "2026" — short enough for a card title. */
export function periodLabel(period: Period): string {
  const month = MONTHS[period.month - 1].slice(0, 3);
  if (period.scope === 'year') return String(period.year);
  if (period.scope === 'month') return `${month} ${period.year}`;
  return `${period.day} ${month} ${period.year}`;
}

export function yearOptions(back = 5): number[] {
  const currentYear = new Date().getFullYear();
  return Array.from({ length: back + 1 }, (_, index) => currentYear + 1 - index);
}

interface PeriodPickerProps {
  value: Period;
  onChange: (period: Period) => void;
  /**
   * `day-month-year` is the full cascade: pick a date, a whole month, or a
   * whole year. `month-or-year` drops the day, `month` forces a single month
   * (day-level charts need one) and `year` shows the year alone.
   */
  mode?: 'day-month-year' | 'month-or-year' | 'month' | 'year';
  className?: string;
  /** Screen-reader name — these sit inside cards with no visible label. */
  label?: string;
}

/**
 * Compact date filter that lives inside the card it scopes. Cards each carry
 * their own period, so the dashboard has no page-wide date filter.
 *
 * The dropdowns read right to left: choosing "Whole year" in the month slot
 * widens the period, and choosing "Whole month" in the day slot does the same.
 */
export function PeriodPicker({
  value,
  onChange,
  mode = 'month-or-year',
  className,
  label = 'Period',
}: PeriodPickerProps) {
  const showDay = mode === 'day-month-year' && value.scope === 'day';
  const showDaySlot = mode === 'day-month-year' && value.scope !== 'year';
  const showMonth = mode !== 'year';
  const allowWholeYear = mode === 'day-month-year' || mode === 'month-or-year';

  // A period left on "whole year" by another card still has to show a real
  // month here when this picker cannot offer that option.
  const monthValue = value.scope === 'year' && allowWholeYear ? WHOLE_YEAR : String(value.month);
  const dayValue = showDay ? String(value.day) : WHOLE_MONTH;
  const dayCount = daysInMonth(value.year, value.month);

  function handleDay(next: string) {
    if (next === WHOLE_MONTH) onChange({ ...value, scope: 'month' });
    else onChange({ ...value, scope: 'day', day: Number(next) });
  }

  function handleMonth(next: string) {
    if (next === WHOLE_YEAR) {
      onChange({ ...value, scope: 'year' });
      return;
    }
    const month = Number(next);
    // 31 January → February has to clamp to the 28th rather than roll over.
    const day = Math.min(value.day, daysInMonth(value.year, month));
    const scope = value.scope === 'year' ? (mode === 'day-month-year' ? 'day' : 'month') : value.scope;
    onChange({ ...value, scope, month, day });
  }

  function handleYear(next: string) {
    const year = Number(next);
    onChange({ ...value, year, day: Math.min(value.day, daysInMonth(year, value.month)) });
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
      {showDaySlot && (
        <Select value={dayValue} onValueChange={handleDay}>
          <SelectTrigger className="h-8 w-[6.5rem] text-xs" aria-label={`${label} — day`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={WHOLE_MONTH}>Whole month</SelectItem>
            {Array.from({ length: dayCount }, (_, index) => index + 1).map((day) => (
              <SelectItem key={day} value={String(day)}>
                {day}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      {showMonth && (
        <Select value={monthValue} onValueChange={handleMonth}>
          <SelectTrigger className="h-8 w-[7.5rem] text-xs" aria-label={`${label} — month`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {allowWholeYear && <SelectItem value={WHOLE_YEAR}>Whole year</SelectItem>}
            {MONTHS.map((name, index) => (
              <SelectItem key={name} value={String(index + 1)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <Select value={String(value.year)} onValueChange={handleYear}>
        <SelectTrigger className="h-8 w-[5.25rem] text-xs" aria-label={`${label} — year`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {yearOptions().map((year) => (
            <SelectItem key={year} value={String(year)}>
              {year}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
