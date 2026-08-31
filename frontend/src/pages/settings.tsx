import {
  AlertTriangle,
  CalendarCheck,
  HandCoins,
  Loader2,
  Search,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { SegmentedControl } from '@/components/segmented-control';
import { EmptyState, ErrorState } from '@/components/states';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiQuery } from '@/hooks/use-api-query';
import { ApiError, api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  Employee,
  MaintenancePreview,
  MaintenanceResource,
  MaintenanceResult,
  MaintenanceStats,
} from '@/types';

type Scope = 'all' | 'range';

/** Mirrors the server's phrase rule so the dialog can show it before asking. */
function phraseFor(resource: MaintenanceResource, scope: Scope): string {
  const noun = resource.toUpperCase();
  return scope === 'all' ? `DELETE ALL ${noun}` : `DELETE ${noun}`;
}

/* -------------------------------------------------------------------------- */

interface ConfirmState {
  title: string;
  body: React.ReactNode;
  phrase: string;
  run: () => Promise<void>;
}

/** Shared "type the phrase to continue" gate for every destructive action. */
function ConfirmDialog({
  state,
  onClose,
}: {
  state: ConfirmState | null;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  // Clear the box whenever a different action opens the dialog.
  useEffect(() => setTyped(''), [state]);

  const matches = state ? typed.trim() === state.phrase : false;

  async function confirm() {
    if (!state || !matches) return;
    setBusy(true);
    try {
      await state.run();
      onClose();
    } catch (error) {
      // Stay open so the typed phrase isn't lost on a retryable failure.
      toast.error(error instanceof ApiError ? error.message : 'Could not complete the deletion');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog
      open={Boolean(state)}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{state?.title}</AlertDialogTitle>
          <AlertDialogDescription>{state?.body}</AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-2">
          <Label htmlFor="confirm-phrase" className="text-xs text-muted-foreground">
            Type <span className="font-mono font-semibold text-foreground">{state?.phrase}</span> to
            continue
          </Label>
          <Input
            id="confirm-phrase"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={state?.phrase}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
          />
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className={cn(buttonVariants({ variant: 'destructive' }))}
            disabled={!matches || busy}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/* -------------------------------------------------------------------------- */

function StatStrip({ items, loading }: { items: { label: string; value: React.ReactNode }[]; loading: boolean }) {
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-4">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{item.label}</dt>
          <dd className="font-semibold tabular-nums">
            {loading ? <Skeleton className="h-5 w-16" /> : item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function DangerCard({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-base">{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */

/**
 * Attendance, advances and salary all delete the same way: everything, or a
 * date range. The live preview count comes from the server so the number in
 * the confirmation is the number that will actually go.
 */
function RangedDeleteCard({
  resource,
  icon,
  title,
  description,
  rangeNote,
  stats,
  loading,
  onDeleted,
  onConfirm,
}: {
  resource: Exclude<MaintenanceResource, 'employees'>;
  icon: LucideIcon;
  title: string;
  description: string;
  rangeNote?: string;
  stats: { label: string; value: React.ReactNode }[];
  loading: boolean;
  onDeleted: () => void;
  onConfirm: (state: ConfirmState) => void;
}) {
  const [scope, setScope] = useState<Scope>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const rangeReady = scope === 'range' && Boolean(from || to);
  const previewEnabled = scope === 'all' || rangeReady;

  const { data: preview, loading: previewing } = useApiQuery<MaintenancePreview>(
    (signal) =>
      api.get<MaintenancePreview>(
        `/maintenance/${resource}/preview`,
        scope === 'range' ? { from: from || undefined, to: to || undefined } : undefined,
        signal,
      ),
    [resource, scope, from, to],
    { enabled: previewEnabled },
  );

  const count = previewEnabled ? (preview?.count ?? 0) : 0;
  const invalidRange = Boolean(from && to && from > to);

  async function run() {
    const response = await api.delete<MaintenanceResult>(`/maintenance/${resource}`, {
      confirm: phraseFor(resource, scope),
      from: scope === 'range' ? from || undefined : undefined,
      to: scope === 'range' ? to || undefined : undefined,
    });
    toast.success(`Deleted ${response.deleted.toLocaleString()} ${resource} record(s)`);
    onDeleted();
  }

  function openConfirm() {
    onConfirm({
      title: `Delete ${count.toLocaleString()} ${resource} record(s)?`,
      body:
        scope === 'all'
          ? `Every ${resource} row will be permanently removed. There is no undo — take a database backup first if you are unsure.`
          : `Records from ${from ? formatDate(from) : 'the beginning'} to ${
              to ? formatDate(to) : 'the latest entry'
            } will be permanently removed. There is no undo.`,
      phrase: phraseFor(resource, scope),
      run,
    });
  }

  return (
    <DangerCard icon={icon} title={title} description={description}>
      <StatStrip items={stats} loading={loading} />

      <SegmentedControl
        label={`What to delete from ${resource}`}
        value={scope}
        onChange={(next) => setScope(next)}
        options={[
          { value: 'all', label: 'Everything' },
          { value: 'range', label: 'Date range' },
        ]}
      />

      {scope === 'range' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${resource}-from`} className="text-xs text-muted-foreground">
                From
              </Label>
              <Input
                id={`${resource}-from`}
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => setFrom(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${resource}-to`} className="text-xs text-muted-foreground">
                To
              </Label>
              <Input
                id={`${resource}-to`}
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => setTo(event.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {rangeNote ?? 'Both bounds are inclusive. Leave one empty to go open-ended.'}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="destructive"
          onClick={openConfirm}
          disabled={loading || previewing || invalidRange || !previewEnabled || count === 0}
        >
          <Trash2 className="h-4 w-4" />
          {previewing ? 'Counting…' : `Delete ${count.toLocaleString()} record(s)`}
        </Button>

        {invalidRange ? (
          <span className="text-xs text-destructive">“From” must be on or before “To”.</span>
        ) : scope === 'range' && !rangeReady ? (
          <span className="text-xs text-muted-foreground">Pick at least one bound.</span>
        ) : count === 0 && !previewing && previewEnabled ? (
          <span className="text-xs text-muted-foreground">Nothing matches this scope.</span>
        ) : null}
      </div>
    </DangerCard>
  );
}

/* -------------------------------------------------------------------------- */

/** Employees: search and remove one, or wipe the roster and all its history. */
function EmployeeDeleteCard({
  stats,
  loading,
  onDeleted,
  onConfirm,
}: {
  stats: MaintenanceStats['employees'] | undefined;
  loading: boolean;
  onDeleted: () => void;
  onConfirm: (state: ConfirmState) => void;
}) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');

  // Keystrokes shouldn't each fire a request.
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const {
    data: employees,
    loading: searching,
    error,
    refetch,
  } = useApiQuery<Employee[]>(
    (signal) =>
      api.get<Employee[]>('/employees', debounced ? { search: debounced } : undefined, signal),
    [debounced],
  );

  const results = useMemo(() => employees ?? [], [employees]);
  const total = stats?.total ?? 0;

  function confirmDeleteOne(employee: Employee) {
    onConfirm({
      title: `Delete ${employee.name}?`,
      body: `This removes the employee along with every attendance, advance, salary record and login belonging to them. There is no undo.`,
      // Typing the name makes it impossible to delete the wrong row by reflex.
      phrase: employee.name,
      run: async () => {
        await api.delete(`/employees/${employee.id}`, { force: 'true' });
        toast.success(`${employee.name} and their history were deleted`);
        refetch();
        onDeleted();
      },
    });
  }

  function confirmDeleteAll() {
    onConfirm({
      title: `Delete all ${total.toLocaleString()} employees?`,
      body: `This wipes the entire roster and cascades to every attendance record, advance, payslip and employee login. Admin logins are not affected. There is no undo — take a database backup first.`,
      phrase: phraseFor('employees', 'all'),
      run: async () => {
        const response = await api.delete<MaintenanceResult>('/maintenance/employees', {
          confirm: phraseFor('employees', 'all'),
        });
        const c = response.cascade;
        toast.success(
          `Deleted ${response.deleted.toLocaleString()} employee(s)` +
            (c
              ? ` · ${c.attendance.toLocaleString()} attendance, ${c.advances.toLocaleString()} advances, ${c.salaries.toLocaleString()} salaries, ${c.logins} login(s)`
              : ''),
        );
        refetch();
        onDeleted();
      },
    });
  }

  return (
    <DangerCard
      icon={Users}
      title="Delete employees"
      description="Search for one employee and remove them, or clear the whole roster. Deleting an employee also deletes their attendance, advances, salary history and login."
    >
      <StatStrip
        loading={loading}
        items={[
          { label: 'Employees', value: total.toLocaleString() },
          { label: 'Active', value: (stats?.active ?? 0).toLocaleString() },
          { label: 'Inactive', value: (stats?.inactive ?? 0).toLocaleString() },
        ]}
      />

      <div className="space-y-2">
        <Label htmlFor="employee-search" className="text-xs text-muted-foreground">
          Find an employee
        </Label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="employee-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, phone or role…"
            className="pl-8"
          />
          {searching && (
            <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>

        {error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : results.length === 0 && !searching ? (
          <EmptyState
            title="No employees found"
            description={search ? `Nothing matches “${search}”.` : 'The roster is empty.'}
          />
        ) : (
          <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border scrollbar-thin">
            {results.map((employee) => (
              <li key={employee.id} className="flex items-center gap-3 p-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-medium">{employee.name}</p>
                    {employee.status === 'N' && <Badge variant="secondary">Inactive</Badge>}
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {employee.role ?? 'Worker'} · {employee.contactNo}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => confirmDeleteOne(employee)}
                  aria-label={`Delete ${employee.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <Button variant="destructive" onClick={confirmDeleteAll} disabled={loading || total === 0}>
          <Trash2 className="h-4 w-4" />
          {total === 0 ? 'Nothing to delete' : `Delete all ${total.toLocaleString()} employees`}
        </Button>
        <span className="text-xs text-muted-foreground">
          Cascades to attendance, advances, salary and employee logins.
        </span>
      </div>
    </DangerCard>
  );
}

/* -------------------------------------------------------------------------- */

export default function SettingsPage() {
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const { data, loading, error, refetch } = useApiQuery<MaintenanceStats>(
    (signal) => api.get<MaintenanceStats>('/maintenance/stats', undefined, signal),
    [],
  );

  const salaryYears =
    data?.salaries.earliestYear && data?.salaries.latestYear
      ? data.salaries.earliestYear === data.salaries.latestYear
        ? String(data.salaries.earliestYear)
        : `${data.salaries.earliestYear}–${data.salaries.latestYear}`
      : '—';

  return (
    <div className="mx-auto h-full w-full max-w-3xl overflow-y-auto scrollbar-thin">
      <div className="space-y-4 pb-6">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div>
            <h2 className="text-sm font-semibold text-destructive">Danger zone</h2>
            <p className="text-xs text-muted-foreground">
              Permanent bulk deletions, visible to administrators only. Every action asks you to
              type a confirmation phrase, and none of them can be undone.
            </p>
          </div>
        </div>

        {error && <ErrorState message={error} onRetry={refetch} />}

        <EmployeeDeleteCard
          stats={data?.employees}
          loading={loading}
          onDeleted={refetch}
          onConfirm={setConfirmState}
        />

        <RangedDeleteCard
          resource="attendance"
          icon={CalendarCheck}
          title="Delete attendance records"
          description="Clears punches for every employee. Salary already generated keeps its figures — only the underlying attendance goes."
          stats={[
            { label: 'Records', value: (data?.attendance.total ?? 0).toLocaleString() },
            { label: 'Earliest', value: formatDate(data?.attendance.earliest) },
            { label: 'Latest', value: formatDate(data?.attendance.latest) },
          ]}
          loading={loading}
          onDeleted={refetch}
          onConfirm={setConfirmState}
        />

        <RangedDeleteCard
          resource="advances"
          icon={HandCoins}
          title="Delete advances"
          description="Removes advance entries and their uploaded attachments."
          stats={[
            { label: 'Advances', value: (data?.advances.total ?? 0).toLocaleString() },
            { label: 'Earliest', value: formatDate(data?.advances.earliest) },
            { label: 'Latest', value: formatDate(data?.advances.latest) },
          ]}
          loading={loading}
          onDeleted={refetch}
          onConfirm={setConfirmState}
        />

        <RangedDeleteCard
          resource="salaries"
          icon={Wallet}
          title="Delete salary records"
          description="Removes generated and paid payslips. Attendance and advances are left untouched, so a month can be regenerated afterwards."
          rangeNote="Salary is filed by month, so a range covers whole months — the month containing “From” through the month containing “To”."
          stats={[
            { label: 'Payslips', value: (data?.salaries.total ?? 0).toLocaleString() },
            { label: 'Years', value: salaryYears },
          ]}
          loading={loading}
          onDeleted={refetch}
          onConfirm={setConfirmState}
        />
      </div>

      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
}
