import { CalendarDays, Eraser, Loader2, Save, Search, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { MonthPicker } from '@/components/month-picker';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { RecordCard, RecordCardList } from '@/components/record-card';
import { useAuth } from '@/context/auth-context';
import { useApiQuery } from '@/hooks/use-api-query';
import { useIsMobile } from '@/hooks/use-media-query';
import { ApiError, api } from '@/lib/api';
import {
  computeSpanHours,
  computeWorkingHours,
  formatDate,
  formatHours,
  monthLabel,
  toDateInput,
} from '@/lib/format';
import { useMonthState } from '@/pages/use-month-state';
import { cn } from '@/lib/utils';
import type {
  DailyAttendanceResponse,
  DailyAttendanceRow,
  MonthlyAttendanceResponse,
  PunchSource,
} from '@/types';

interface EditableRow {
  startTime: string;
  endTime: string;
  lunchHours: string;
  /** When false the lunch break is recorded but not subtracted from the day. */
  deductLunch: boolean;
  /** Carried through untouched: punch sources come from the device sync, not
      from this grid, and the server nulls whatever the payload omits. */
  inSource: PunchSource | null;
  outSource: PunchSource | null;
}

const DEFAULT_SHIFT: EditableRow = {
  startTime: '09:00',
  endTime: '18:00',
  lunchHours: '1',
  deductLunch: true,
  inSource: null,
  outSource: null,
};

function toEditable(rows: DailyAttendanceRow[]): Record<number, EditableRow> {
  const map: Record<number, EditableRow> = {};
  for (const row of rows) {
    map[row.employeeId] = {
      startTime: row.startTime,
      endTime: row.endTime,
      lunchHours: String(row.lunchHours ?? 0),
      // A stored lunch of 0 means nothing was deducted for that day.
      deductLunch: (row.lunchHours ?? 0) > 0,
      inSource: row.inSource,
      outSource: row.outSource,
    };
  }
  return map;
}

const BLANK_ROW: EditableRow = {
  startTime: '',
  endTime: '',
  lunchHours: '0',
  deductLunch: false,
  inSource: null,
  outSource: null,
};

/** Lunch hours that actually count against the day. */
function effectiveLunch(edit: EditableRow): number {
  return edit.deductLunch ? Number(edit.lunchHours) || 0 : 0;
}

function DailyTab() {
  const isMobile = useIsMobile();
  const { isAdmin } = useAuth();
  const [date, setDate] = useState(toDateInput());
  const [edits, setEdits] = useState<Record<number, EditableRow>>({});
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [filterTerm, setFilterTerm] = useState('');
  const [isPending, startTransition] = useTransition();
  /** Employees whose rows will be written when saving. */
  const [selected, setSelected] = useState<Set<number>>(new Set());
  /** Bulk-entry values applied to every selected employee at once. */
  const [bulk, setBulk] = useState<EditableRow>({ ...DEFAULT_SHIFT });

  const { data, loading, error, refetch } = useApiQuery<DailyAttendanceResponse>(
    (signal) => api.get<DailyAttendanceResponse>('/attendance/daily', { date }, signal),
    [date],
  );

  // Reset the editable grid and the selection whenever a new day is loaded.
  useEffect(() => {
    if (!data) return;
    setEdits(toEditable(data.records));
    setSelected(new Set(data.records.map((row) => row.employeeId)));
  }, [data]);

  const rows = useMemo(() => data?.records ?? [], [data]);

  // Filtering runs in a transition so typing never blocks on a long roster.
  const visibleRows = useMemo(() => {
    const needle = filterTerm.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.name.toLowerCase().includes(needle) || (row.role ?? '').toLowerCase().includes(needle),
    );
  }, [rows, filterTerm]);

  function handleSearchChange(value: string) {
    setSearch(value);
    startTransition(() => setFilterTerm(value));
  }

  function update(employeeId: number, patch: Partial<EditableRow>) {
    setEdits((prev) => ({
      ...prev,
      [employeeId]: { ...DEFAULT_SHIFT, ...prev[employeeId], ...patch },
    }));
  }

  function toggleRow(employeeId: number, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(employeeId);
      else next.delete(employeeId);
      return next;
    });
  }

  /** Select-all applies to the rows currently visible, not the whole roster. */
  function toggleVisible(checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const row of visibleRows) {
        if (checked) next.add(row.employeeId);
        else next.delete(row.employeeId);
      }
      return next;
    });
  }

  const selectedVisible = visibleRows.filter((row) => selected.has(row.employeeId));
  const allVisibleSelected = visibleRows.length > 0 && selectedVisible.length === visibleRows.length;

  const totals = useMemo(() => {
    let total = 0;
    let actual = 0;
    let present = 0;
    for (const row of visibleRows) {
      const edit = edits[row.employeeId];
      if (!edit?.startTime || !edit?.endTime) continue;
      const span = computeSpanHours(edit.startTime, edit.endTime);
      const payable = computeWorkingHours(edit.startTime, edit.endTime, effectiveLunch(edit));
      total += span;
      actual += payable;
      if (payable > 0) present += 1;
    }
    return {
      total: Math.round(total * 100) / 100,
      actual: Math.round(actual * 100) / 100,
      present,
    };
  }, [visibleRows, edits]);

  /** Only selected rows can be dirty — unselected rows are never written. */
  const dirty = useMemo(() => {
    return rows.some((row) => {
      if (!selected.has(row.employeeId)) return false;
      const edit = edits[row.employeeId];
      if (!edit) return false;
      return (
        edit.startTime !== row.startTime ||
        edit.endTime !== row.endTime ||
        effectiveLunch(edit) !== row.lunchHours
      );
    });
  }, [rows, edits, selected]);

  /** Writes the bulk-entry values onto every selected row that is visible. */
  function applyBulk(onlyEmpty = false) {
    if (selectedVisible.length === 0) {
      toast.error('Select at least one employee');
      return;
    }
    setEdits((prev) => {
      const next = { ...prev };
      for (const row of selectedVisible) {
        const edit = next[row.employeeId];
        if (onlyEmpty && (edit?.startTime || edit?.endTime)) continue;
        // Bulk entry sets the shift, never the capture source.
        next[row.employeeId] = {
          ...bulk,
          inSource: edit?.inSource ?? null,
          outSource: edit?.outSource ?? null,
        };
      }
      return next;
    });
    toast.success(
      `Applied ${bulk.startTime}–${bulk.endTime} to ${onlyEmpty ? 'empty' : ''} ${selectedVisible.length} row(s)`.replace(
        /\s+/g,
        ' ',
      ),
    );
  }

  function clearSelected() {
    setEdits((prev) => {
      const next = { ...prev };
      for (const row of selectedVisible) {
        next[row.employeeId] = { ...BLANK_ROW };
      }
      return next;
    });
  }

  async function saveSelected() {
    const targets = rows.filter((row) => selected.has(row.employeeId));
    if (targets.length === 0) {
      toast.error('Select at least one employee');
      return;
    }

    setSaving(true);
    try {
      // Unselected employees are left out entirely so their existing
      // attendance for the day is never overwritten or cleared.
      const payload = {
        date,
        records: targets.map((row) => {
          const edit = edits[row.employeeId] ?? BLANK_ROW;
          return {
            employeeId: row.employeeId,
            startTime: edit.startTime || null,
            endTime: edit.endTime || null,
            // Echoed back so an edit here does not erase where the original
            // punch was captured — the server nulls whatever it is not sent.
            inSource: edit.inSource,
            outSource: edit.outSource,
            // Sending 0 when the toggle is off is what makes the day pay the
            // full span; the server recomputes hours from these three fields.
            lunchHours: effectiveLunch(edit),
          };
        }),
      };
      const response = await api.post<DailyAttendanceResponse>('/attendance/daily', payload);
      const cleared = response.cleared ?? 0;
      toast.success(
        `Saved ${response.saved ?? 0} record(s)${cleared ? `, cleared ${cleared}` : ''}`,
      );
      refetch();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save attendance');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* Single header: date, search, bulk entry and every action on one bar.
          Two columns on a phone, a single wrapping row from `sm` up. */}
      <div className="grid shrink-0 grid-cols-2 items-end gap-3 border-b p-3 sm:flex sm:flex-wrap sm:p-4">
        <div className="space-y-1.5">
          <Label htmlFor="attendance-date" className="text-xs text-muted-foreground">
            Date
          </Label>
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="attendance-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="w-full pl-8 sm:w-[10.5rem]"
            />
          </div>
        </div>

        {/* Everything past the date is admin-only: employees read their own row. */}
        {isAdmin && (
          <>
        <div className="space-y-1.5">
          <Label htmlFor="attendance-search" className="text-xs text-muted-foreground">
            Search
          </Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="attendance-search"
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Name or role…"
              className="w-full pl-8 sm:w-[13rem]"
            />
            {isPending && (
              <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>
        </div>

        <div className="hidden h-9 w-px bg-border sm:block" aria-hidden />

        <div className="space-y-1.5">
          <Label htmlFor="bulk-start" className="text-xs text-muted-foreground">
            Start time
          </Label>
          <Input
            id="bulk-start"
            type="time"
            value={bulk.startTime}
            onChange={(event) => setBulk((prev) => ({ ...prev, startTime: event.target.value }))}
            className="w-full sm:w-[8.5rem]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bulk-end" className="text-xs text-muted-foreground">
            End time
          </Label>
          <Input
            id="bulk-end"
            type="time"
            value={bulk.endTime}
            onChange={(event) => setBulk((prev) => ({ ...prev, endTime: event.target.value }))}
            className="w-full sm:w-[8.5rem]"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bulk-lunch" className="text-xs text-muted-foreground">
            Lunch hr
          </Label>
          <Input
            id="bulk-lunch"
            type="number"
            min="0"
            max="24"
            step="0.25"
            value={bulk.lunchHours}
            disabled={!bulk.deductLunch}
            onChange={(event) => setBulk((prev) => ({ ...prev, lunchHours: event.target.value }))}
            className="w-full sm:w-[6rem]"
          />
        </div>

        <label className="flex h-9 items-center gap-2 whitespace-nowrap text-sm">
          <Checkbox
            checked={bulk.deductLunch}
            onCheckedChange={(checked) =>
              setBulk((prev) => ({
                ...prev,
                deductLunch: checked === true,
                lunchHours:
                  checked === true && (Number(prev.lunchHours) || 0) === 0
                    ? DEFAULT_SHIFT.lunchHours
                    : prev.lunchHours,
              }))
            }
            aria-label="Deduct lunch for all selected employees"
          />
          Deduct lunch
        </label>

        <Button
          size="sm"
          className="h-9 w-full sm:w-auto"
          onClick={() => applyBulk(false)}
          disabled={loading || selectedVisible.length === 0}
          title={`Apply ${bulk.startTime}–${bulk.endTime} to the selected rows`}
        >
          <Wand2 className="h-4 w-4" />
          Apply ({selectedVisible.length})
        </Button>

        <div className="col-span-2 flex flex-wrap items-end gap-2 sm:ml-auto">
          <span className="flex h-9 items-center whitespace-nowrap text-sm text-muted-foreground">
            {selected.size} selected ·{' '}
            {computeWorkingHours(bulk.startTime, bulk.endTime, effectiveLunch(bulk)).toFixed(2)} hr
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-9 flex-1 sm:flex-none"
            onClick={clearSelected}
            disabled={loading || selectedVisible.length === 0}
          >
            <Eraser className="h-4 w-4" />
            Clear
          </Button>
          <Button
            className="h-9 flex-1 sm:flex-none"
            size="sm"
            onClick={saveSelected}
            disabled={saving || loading || selected.size === 0 || !dirty}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save ({selected.size})
          </Button>
        </div>
          </>
        )}
      </div>

      {loading ? (
        <TableSkeleton columns={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : rows.length === 0 ? (
        <EmptyState title="No active employees" description="Add employees before recording attendance." />
      ) : visibleRows.length === 0 ? (
        <EmptyState title="No matching employees" description={`Nothing matches “${search}”.`} />
      ) : isMobile ? (
        <>
          {isAdmin && (
            <div className="flex shrink-0 items-center gap-2 border-b p-3 text-sm">
              <Checkbox
                checked={allVisibleSelected}
                onCheckedChange={(checked) => toggleVisible(checked === true)}
                aria-label="Select all listed employees"
              />
              <span className="text-muted-foreground">Select all · {selected.size} selected</span>
            </div>
          )}
          <RecordCardList>
            {visibleRows.map((row) => {
              const edit = edits[row.employeeId] ?? BLANK_ROW;
              const isSelected = selected.has(row.employeeId);
              const spanHours = computeSpanHours(edit.startTime, edit.endTime);
              const actualHours = computeWorkingHours(
                edit.startTime,
                edit.endTime,
                effectiveLunch(edit),
              );
              return (
                <RecordCard
                  key={row.employeeId}
                  title={row.name}
                  badge={row.status === 'N' ? <Badge variant="secondary">Inactive</Badge> : undefined}
                  value={actualHours.toFixed(2)}
                  valueLabel="Actual hr"
                  className={cn(isAdmin && !isSelected && 'opacity-60')}
                  leading={
                    isAdmin ? (
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={(checked) => toggleRow(row.employeeId, checked === true)}
                        aria-label={`Select ${row.name}`}
                      />
                    ) : undefined
                  }
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        Start time
                      </Label>
                      <Input
                        type="time"
                        value={edit.startTime}
                        disabled={!isSelected}
                        onChange={(event) => update(row.employeeId, { startTime: event.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        End time
                      </Label>
                      <Input
                        type="time"
                        value={edit.endTime}
                        disabled={!isSelected}
                        onChange={(event) => update(row.employeeId, { endTime: event.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        Lunch hr
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        max="24"
                        step="0.25"
                        value={edit.lunchHours}
                        disabled={!isAdmin || !isSelected || !edit.deductLunch}
                        onChange={(event) => update(row.employeeId, { lunchHours: event.target.value })}
                      />
                    </div>
                    <div className="flex flex-col justify-end gap-1.5 pb-1">
                      <label className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={edit.deductLunch}
                          disabled={!isSelected}
                          onCheckedChange={(checked) =>
                            update(row.employeeId, {
                              deductLunch: checked === true,
                              lunchHours:
                                checked === true && (Number(edit.lunchHours) || 0) === 0
                                  ? DEFAULT_SHIFT.lunchHours
                                  : edit.lunchHours,
                            })
                          }
                          aria-label={`Deduct lunch for ${row.name}`}
                        />
                        Deduct lunch
                      </label>
                      <p className="text-xs text-muted-foreground">Total {spanHours.toFixed(2)} hr</p>
                    </div>
                  </div>
                </RecordCard>
              );
            })}
          </RecordCardList>
        </>
      ) : (
        <Table containerClassName="min-h-0 flex-1">
          <TableHeader className="sticky top-0 z-20 bg-card">
            <TableRow>
              {isAdmin && (
                <TableHead className="w-10">
                  <Checkbox
                    checked={allVisibleSelected}
                    onCheckedChange={(checked) => toggleVisible(checked === true)}
                    aria-label="Select all listed employees"
                  />
                </TableHead>
              )}
              <TableHead className="min-w-[11rem]">Name</TableHead>
              <TableHead className="w-[8.5rem]">Start time</TableHead>
              <TableHead className="w-[8.5rem]">End time</TableHead>
              <TableHead className="w-[5.5rem] text-center">Deduct lunch</TableHead>
              <TableHead className="w-[7rem]">Lunch hr</TableHead>
              <TableHead className="w-[7.5rem] text-right">Total working hr</TableHead>
              <TableHead className="w-[8rem] text-right">Actual working hr</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleRows.map((row) => {
              const edit = edits[row.employeeId] ?? BLANK_ROW;
              const isSelected = selected.has(row.employeeId);
              const spanHours = computeSpanHours(edit.startTime, edit.endTime);
              const actualHours = computeWorkingHours(
                edit.startTime,
                edit.endTime,
                effectiveLunch(edit),
              );
              return (
                <TableRow key={row.employeeId} className={cn(isAdmin && !isSelected && 'opacity-60')}>
                  {isAdmin && (
                    <TableCell>
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={(checked) => toggleRow(row.employeeId, checked === true)}
                        aria-label={`Select ${row.name}`}
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium">{row.name}</p>
                      {row.status === 'N' && <Badge variant="secondary">Inactive</Badge>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Input
                      type="time"
                      value={edit.startTime}
                      disabled={!isAdmin || !isSelected}
                      onChange={(event) => update(row.employeeId, { startTime: event.target.value })}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      type="time"
                      value={edit.endTime}
                      disabled={!isAdmin || !isSelected}
                      onChange={(event) => update(row.employeeId, { endTime: event.target.value })}
                    />
                  </TableCell>
                  <TableCell className="text-center">
                    <Checkbox
                      checked={edit.deductLunch}
                      disabled={!isAdmin || !isSelected}
                      onCheckedChange={(checked) =>
                        update(row.employeeId, {
                          deductLunch: checked === true,
                          // Give the row a sensible lunch value the first time it is enabled.
                          lunchHours:
                            checked === true && (Number(edit.lunchHours) || 0) === 0
                              ? DEFAULT_SHIFT.lunchHours
                              : edit.lunchHours,
                        })
                      }
                      aria-label={`Deduct lunch for ${row.name}`}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min="0"
                      max="24"
                      step="0.25"
                      value={edit.lunchHours}
                      disabled={!isAdmin || !isSelected || !edit.deductLunch}
                      onChange={(event) => update(row.employeeId, { lunchHours: event.target.value })}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {spanHours.toFixed(2)}
                  </TableCell>
                  <TableCell className="text-right">
                    <span
                      className={cn('font-semibold tabular-nums', actualHours === 0 && 'text-muted-foreground')}
                    >
                      {actualHours.toFixed(2)}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={isAdmin ? 6 : 5}>
                {totals.present} of {visibleRows.length} listed present
                {visibleRows.length !== rows.length && ` · ${rows.length} employees total`}
              </TableCell>
              <TableCell className="text-right tabular-nums text-muted-foreground">
                {totals.total.toFixed(2)}
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">
                {totals.actual.toFixed(2)}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      )}
    </Card>
  );
}

const SOURCE_LABEL: Record<PunchSource, string> = { DEVICE: 'Device', MOBILE: 'Mobile' };

/** Where a punch was captured — blank for a day entered by hand in the grid. */
function SourceBadge({ source }: { source: PunchSource | null }) {
  if (!source) return <span className="text-muted-foreground/40">—</span>;
  return (
    <Badge variant={source === 'DEVICE' ? 'secondary' : 'outline'} className="font-normal">
      {SOURCE_LABEL[source]}
    </Badge>
  );
}

/** Time as stored ("09:00"), or a dash when the punch is missing. */
function punchTime(value: string) {
  return value || '—';
}

function MonthlyTab() {
  const isMobile = useIsMobile();
  const { month, year, setMonthYear } = useMonthState();
  const [search, setSearch] = useState('');
  const [filterTerm, setFilterTerm] = useState('');
  const [isPending, startTransition] = useTransition();

  const { data, loading, error, refetch } = useApiQuery<MonthlyAttendanceResponse>(
    (signal) => api.get<MonthlyAttendanceResponse>('/attendance/monthly', { month, year }, signal),
    [month, year],
  );

  const entries = useMemo(() => data?.entries ?? [], [data]);

  const visibleEntries = useMemo(() => {
    const needle = filterTerm.trim().toLowerCase();
    if (!needle) return entries;
    return entries.filter(
      (entry) =>
        entry.name.toLowerCase().includes(needle) ||
        (entry.role ?? '').toLowerCase().includes(needle),
    );
  }, [entries, filterTerm]);

  function handleSearchChange(value: string) {
    setSearch(value);
    startTransition(() => setFilterTerm(value));
  }

  /** The footer counts what is on screen; the header band covers the month. */
  const shown = useMemo(() => {
    const hours = visibleEntries.reduce((sum, entry) => sum + entry.totalWorkingHours, 0);
    return {
      hours: Math.round(hours * 100) / 100,
      employees: new Set(visibleEntries.map((entry) => entry.employeeId)).size,
    };
  }, [visibleEntries]);

  const totals = data?.totals;

  return (
    <Card className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-col gap-3 border-b p-3 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium">
              {monthLabel(month)} {year}
            </p>
            <p className="text-xs text-muted-foreground">
              One row per employee per day worked, with where each punch came from.
            </p>
          </div>
          <MonthPicker month={month} year={year} onChange={setMonthYear} />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Name or role…"
              aria-label="Filter punch log"
              className="w-full pl-8 sm:w-[13rem]"
            />
            {isPending && (
              <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>

          {totals && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>
                <span className="font-medium text-foreground">{totals.entries}</span> entries
              </span>
              <span>
                <span className="font-medium text-foreground">{totals.employees}</span> employees
              </span>
              <span>
                <span className="font-medium text-foreground">{formatHours(totals.totalHours)}</span>{' '}
                worked
              </span>
              <span>
                <span className="font-medium text-foreground">{totals.devicePunches}</span> device ·{' '}
                <span className="font-medium text-foreground">{totals.mobilePunches}</span> mobile
              </span>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <TableSkeleton columns={7} />
      ) : error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : entries.length === 0 ? (
        <EmptyState title="Nothing recorded" description="No attendance found for this month." />
      ) : visibleEntries.length === 0 ? (
        <EmptyState title="No matching entries" description={`Nothing matches “${search}”.`} />
      ) : isMobile ? (
        <RecordCardList>
          {visibleEntries.map((entry) => (
            <RecordCard
              key={entry.id}
              title={entry.name}
              badge={entry.status === 'N' ? <Badge variant="secondary">Inactive</Badge> : undefined}
              value={entry.totalWorkingHours.toFixed(2)}
              valueLabel="Hours"
              fields={[
                { label: 'Date', value: formatDate(entry.date) },
                { label: 'Lunch hr', value: entry.lunchHours.toFixed(2) },
                {
                  label: 'In',
                  value: (
                    <span className="flex items-center gap-1.5">
                      {punchTime(entry.startTime)}
                      <SourceBadge source={entry.inSource} />
                    </span>
                  ),
                },
                {
                  label: 'Out',
                  value: (
                    <span className="flex items-center gap-1.5">
                      {punchTime(entry.endTime)}
                      <SourceBadge source={entry.outSource} />
                    </span>
                  ),
                },
              ]}
            />
          ))}
        </RecordCardList>
      ) : (
        <Table containerClassName="min-h-0 flex-1">
          <TableHeader className="sticky top-0 z-20 bg-card">
            <TableRow>
              <TableHead className="w-[7.5rem]">Date</TableHead>
              <TableHead className="min-w-[11rem]">Name</TableHead>
              <TableHead className="w-[6rem]">In</TableHead>
              <TableHead className="w-[6rem]">Out</TableHead>
              <TableHead className="w-[6.5rem]">In source</TableHead>
              <TableHead className="w-[6.5rem]">Out source</TableHead>
              <TableHead className="w-[6rem] text-right">Lunch hr</TableHead>
              <TableHead className="w-[6.5rem] text-right">Hours</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleEntries.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {formatDate(entry.date)}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium">{entry.name}</p>
                    {entry.status === 'N' && <Badge variant="secondary">Inactive</Badge>}
                  </div>
                </TableCell>
                <TableCell className="tabular-nums">{punchTime(entry.startTime)}</TableCell>
                <TableCell className="tabular-nums">{punchTime(entry.endTime)}</TableCell>
                <TableCell>
                  <SourceBadge source={entry.inSource} />
                </TableCell>
                <TableCell>
                  <SourceBadge source={entry.outSource} />
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {entry.lunchHours.toFixed(2)}
                </TableCell>
                <TableCell
                  className={cn(
                    'text-right font-semibold tabular-nums',
                    entry.totalWorkingHours === 0 && 'text-muted-foreground',
                  )}
                >
                  {entry.totalWorkingHours.toFixed(2)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={6}>
                {visibleEntries.length} entries · {shown.employees} employees
                {visibleEntries.length !== entries.length && ` · ${entries.length} in the month`}
              </TableCell>
              <TableCell />
              <TableCell className="text-right font-semibold tabular-nums">
                {shown.hours.toFixed(2)}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      )}
    </Card>
  );
}

export default function AttendancePage() {
  return (
    <div className="mx-auto flex h-full w-full max-w-[100rem] flex-col">
      <Tabs defaultValue="daily" className="flex min-h-0 flex-1 flex-col">
        <TabsList className="w-fit shrink-0">
          <TabsTrigger value="daily">Daily</TabsTrigger>
          <TabsTrigger value="monthly">Monthly</TabsTrigger>
        </TabsList>

        <TabsContent value="daily" className="min-h-0 flex-1 data-[state=inactive]:hidden">
          <DailyTab />
        </TabsContent>
        <TabsContent value="monthly" className="min-h-0 flex-1 data-[state=inactive]:hidden">
          <MonthlyTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
