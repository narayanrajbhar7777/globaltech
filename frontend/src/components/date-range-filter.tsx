import { CalendarRange } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toDateInput } from '@/lib/format';

export interface DateRange {
  from: string;
  to: string;
}

/** Inclusive range covering the calendar month that contains `date`. */
export function monthRangeOf(date = new Date()): DateRange {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return { from: toDateInput(start), to: toDateInput(end) };
}

function daysBack(days: number): DateRange {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  return { from: toDateInput(start), to: toDateInput(end) };
}

function yearToDate(): DateRange {
  const now = new Date();
  return { from: toDateInput(new Date(now.getFullYear(), 0, 1)), to: toDateInput(now) };
}

const PRESETS: { label: string; build: () => DateRange }[] = [
  { label: 'This month', build: () => monthRangeOf() },
  { label: 'Last 30 days', build: () => daysBack(30) },
  { label: 'Last 3 months', build: () => daysBack(90) },
  { label: 'This year', build: yearToDate },
];

interface DateRangeFilterProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
  className?: string;
}

/** From/To pickers plus one-click presets. Applies to every metric on the page. */
export function DateRangeFilter({ value, onChange, className }: DateRangeFilterProps) {
  const activePreset = PRESETS.find((preset) => {
    const range = preset.build();
    return range.from === value.from && range.to === value.to;
  });

  return (
    <div className={className}>
      <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
        <div className="space-y-1.5">
          <Label htmlFor="range-from" className="text-xs text-muted-foreground">
            From
          </Label>
          <div className="relative">
            <CalendarRange className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="range-from"
              type="date"
              value={value.from}
              max={value.to}
              onChange={(event) => onChange({ ...value, from: event.target.value })}
              className="w-full pl-8 sm:w-[10.5rem]"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="range-to" className="text-xs text-muted-foreground">
            To
          </Label>
          <div className="relative">
            <CalendarRange className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="range-to"
              type="date"
              value={value.to}
              min={value.from}
              onChange={(event) => onChange({ ...value, to: event.target.value })}
              className="w-full pl-8 sm:w-[10.5rem]"
            />
          </div>
        </div>

        <div className="col-span-2 flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <Button
              key={preset.label}
              size="sm"
              variant={activePreset?.label === preset.label ? 'default' : 'outline'}
              className="flex-1 sm:flex-none"
              onClick={() => onChange(preset.build())}
            >
              {preset.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
