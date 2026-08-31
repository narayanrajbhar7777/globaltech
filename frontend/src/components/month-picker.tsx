import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MONTHS } from '@/lib/format';

interface MonthPickerProps {
  month: number;
  year: number;
  onChange: (month: number, year: number) => void;
  /** How many years back the year dropdown reaches. */
  yearsBack?: number;
}

/** Month + year selector with prev/next stepping, used by attendance and salary. */
export function MonthPicker({ month, year, onChange, yearsBack = 4 }: MonthPickerProps) {
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: yearsBack + 2 }, (_, index) => currentYear + 1 - index);

  function step(direction: -1 | 1) {
    const next = month + direction;
    if (next < 1) onChange(12, year - 1);
    else if (next > 12) onChange(1, year + 1);
    else onChange(next, year);
  }

  return (
    <div className="flex w-full items-center gap-2 sm:w-auto">
      <Button
        variant="outline"
        size="icon-sm"
        className="shrink-0"
        onClick={() => step(-1)}
        aria-label="Previous month"
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>

      <Select value={String(month)} onValueChange={(value) => onChange(Number(value), year)}>
        <SelectTrigger className="min-w-0 flex-1 sm:w-[8.5rem] sm:flex-none">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {MONTHS.map((name, index) => (
            <SelectItem key={name} value={String(index + 1)}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={String(year)} onValueChange={(value) => onChange(month, Number(value))}>
        <SelectTrigger className="w-[5.5rem] shrink-0 sm:w-[6.5rem]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {years.map((value) => (
            <SelectItem key={value} value={String(value)}>
              {value}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button
        variant="outline"
        size="icon-sm"
        className="shrink-0"
        onClick={() => step(1)}
        aria-label="Next month"
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}
