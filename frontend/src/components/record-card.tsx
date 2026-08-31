import { cn } from '@/lib/utils';

export interface RecordField {
  label: string;
  value: React.ReactNode;
  /** Span both columns — useful for notes or bank details. */
  wide?: boolean;
}

interface RecordCardProps {
  /** Monospace identifier shown above the title. */
  code?: string | number;
  title: React.ReactNode;
  badge?: React.ReactNode;
  /** Headline figure shown top-right (amount, hours, rate…). */
  value?: React.ReactNode;
  valueLabel?: string;
  fields?: RecordField[];
  actions?: React.ReactNode;
  /** Rendered before the code — used for selection checkboxes. */
  leading?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

/**
 * One record rendered as a stacked card, used below the `md` breakpoint in
 * place of a wide table row. Keeps a phone from scrolling sideways to read
 * a single employee, advance or payslip.
 */
export function RecordCard({
  code,
  title,
  badge,
  value,
  valueLabel,
  fields = [],
  actions,
  leading,
  children,
  className,
}: RecordCardProps) {
  return (
    <div className={cn('rounded-lg border bg-card p-3 shadow-sm', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          {leading && <div className="pt-0.5">{leading}</div>}
          <div className="min-w-0">
            {code && <p className="font-mono text-[11px] text-muted-foreground">{code}</p>}
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate font-medium leading-tight">{title}</p>
              {badge}
            </div>
          </div>
        </div>

        {value !== undefined && (
          <div className="shrink-0 text-right">
            {valueLabel && (
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{valueLabel}</p>
            )}
            <p className="font-semibold tabular-nums">{value}</p>
          </div>
        )}
      </div>

      {fields.length > 0 && (
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-3 text-sm">
          {fields.map((field) => (
            <div key={field.label} className={cn('min-w-0', field.wide && 'col-span-2')}>
              <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {field.label}
              </dt>
              <dd className="truncate">{field.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {children && <div className="mt-3 border-t pt-3">{children}</div>}

      {actions && <div className="mt-3 flex flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  );
}

/** Scrollable container for a list of RecordCards. */
export function RecordCardList({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('min-h-0 flex-1 space-y-2 overflow-y-auto scrollbar-thin p-3', className)}>
      {children}
    </div>
  );
}
