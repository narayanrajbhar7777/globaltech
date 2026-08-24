import { useMemo } from 'react';
import { cn } from '@/lib/utils';

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  /** Extra context shown in the hover tooltip. */
  detail?: string;
}

interface BarChartProps {
  data: BarDatum[];
  /** Formats the peak label and the tooltip value. */
  format: (value: number) => string;
  height?: number;
  emptyMessage?: string;
  className?: string;
}

/**
 * Single-series bar chart, dependency free.
 *
 * One series means the card title names it, so no legend is needed. Only the
 * peak is labelled outright; every other value appears on hover, which keeps
 * the plot readable when a month has 31 bars.
 */
export function BarChart({
  data,
  format,
  height = 180,
  emptyMessage = 'Nothing to show for this period.',
  className,
}: BarChartProps) {
  const max = useMemo(() => Math.max(...data.map((point) => point.value), 0), [data]);

  // With many bars, thin the axis labels so they cannot collide.
  const labelEvery = data.length > 24 ? 5 : data.length > 14 ? 2 : 1;

  if (data.length === 0 || max <= 0) {
    return (
      <div
        className={cn('flex items-center justify-center text-sm text-muted-foreground', className)}
        style={{ height }}
      >
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className={cn('w-full', className)}>
      <div className="flex items-end gap-[2px]" style={{ height }} role="img" aria-label="Bar chart">
        {data.map((point, index) => {
          const isPeak = point.value === max;
          const heightPct = point.value > 0 ? Math.max((point.value / max) * 100, 3) : 1.5;
          return (
            <div key={point.key} className="group flex h-full min-w-0 flex-1 flex-col justify-end gap-1">
              <span
                className={cn(
                  'truncate text-center text-[10px] leading-none',
                  isPeak
                    ? 'font-semibold text-foreground'
                    : 'text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100',
                )}
              >
                {point.value > 0 ? format(point.value) : ''}
              </span>
              <div
                className={cn(
                  'w-full rounded-t transition-colors',
                  point.value > 0 ? 'bg-primary/75 group-hover:bg-primary' : 'bg-muted',
                )}
                style={{ height: `${heightPct}%` }}
                title={`${point.label} — ${format(point.value)}${point.detail ? ` · ${point.detail}` : ''}`}
              />
              <span
                className={cn(
                  'truncate text-center text-[10px] leading-none text-muted-foreground',
                  index % labelEvery !== 0 && 'invisible',
                )}
              >
                {point.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
