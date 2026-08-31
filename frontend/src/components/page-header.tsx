import { cn } from '@/lib/utils';

interface PageHeaderProps {
  /** Omit when the topbar already names the page — avoids showing it twice. */
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  const hasHeading = Boolean(title || description);

  // Nothing to render at all.
  if (!hasHeading && !actions) return null;

  // Actions only: keep them on one right-aligned row.
  if (!hasHeading) {
    return (
      <div className={cn('mb-4 flex shrink-0 flex-wrap items-center justify-end gap-2', className)}>
        {actions}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'mb-5 flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0">
        {title && <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>}
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
