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
  /** Show every Nth axis label. Defaults to a count-based guess. */
  labelEvery?: number;
  /** Bar colour (any CSS colour). Falls back to the theme's primary. */
  color?: string;
}

/**
 * Bars sit slightly muted and go full strength on hover. With a custom colour
 * that has to be opacity, since Tailwind cannot build a class for an arbitrary
 * value at runtime.
 */
function barStyle(color: string | undefined): { className: string; style?: React.CSSProperties } {
  if (!color) return { className: 'bg-primary/75 group-hover:bg-primary' };
  return {
    className: 'opacity-[0.78] transition-opacity group-hover:opacity-100',
    style: { backgroundColor: color },
  };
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
  labelEvery: labelEveryProp,
  color,
}: BarChartProps) {
  const max = useMemo(() => Math.max(...data.map((point) => point.value), 0), [data]);
  const bar = barStyle(color);

  // With many bars, thin the axis labels so they cannot collide.
  const labelEvery = labelEveryProp ?? (data.length > 24 ? 5 : data.length > 14 ? 2 : 1);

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
                  point.value > 0 ? bar.className : 'bg-muted',
                )}
                style={{ height: `${heightPct}%`, ...(point.value > 0 ? bar.style : undefined) }}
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

interface HorizontalBarChartProps {
  data: BarDatum[];
  format: (value: number) => string;
  height?: number;
  emptyMessage?: string;
  className?: string;
  /** Bar colour (any CSS colour). Falls back to the theme's primary. */
  color?: string;
}

/**
 * Same single series, laid out as rows. Vertical bars truncate long categorical
 * labels (employee names) to nothing, so those breakdowns use this instead.
 */
export function HorizontalBarChart({
  data,
  format,
  height = 180,
  emptyMessage = 'Nothing to show for this period.',
  className,
  color,
}: HorizontalBarChartProps) {
  const max = useMemo(() => Math.max(...data.map((point) => point.value), 0), [data]);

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
    <div
      className={cn('space-y-2 overflow-y-auto scrollbar-thin pr-1', className)}
      style={{ maxHeight: height }}
      role="img"
      aria-label="Bar chart"
    >
      {data.map((point) => (
        <div key={point.key} className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-2">
          <span className="truncate text-xs text-muted-foreground" title={point.label}>
            {point.label}
          </span>
          <div className="h-2.5 w-full rounded-full bg-muted">
            <div
              className={cn('h-full rounded-full transition-[width]', !color && 'bg-primary/75')}
              style={{
                width: `${Math.max((point.value / max) * 100, 2)}%`,
                ...(color ? { backgroundColor: color, opacity: 0.85 } : undefined),
              }}
              title={`${point.label} — ${format(point.value)}${point.detail ? ` · ${point.detail}` : ''}`}
            />
          </div>
          <span className="text-xs font-medium tabular-nums">{format(point.value)}</span>
        </div>
      ))}
    </div>
  );
}
