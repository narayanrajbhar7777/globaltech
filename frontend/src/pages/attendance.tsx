import { CalendarDays, Eraser, Loader2, Save, Search, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { MonthPicker } from '@/components/month-picker';
import { PageHeader } from '@/components/page-header';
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
import { useApiQuery } from '@/hooks/use-api-query';
import { ApiError, api } from '@/lib/api';
import {
  computeSpanHours,
  computeWorkingHours,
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
} from '@/types';

interface EditableRow {
  startTime: string;
  endTime: string;
  lunchHours: string;
  /** When false the lunch break is recorded but not subtracted from the day. */
  deductLunch: boolean;
}

const DEFAULT_SHIFT: EditableRow = {
  startTime: '09:00',
  endTime: '18:00',
  lunchHours: '1',
  deductLunch: true,
};

function toEditable(rows: DailyAttendanceRow[]): Record<string, EditableRow> {
  return Object.fromEntries(
    rows.map((row) => [
      row.employeeId,
      {
        startTime: row.startTime,
        endTime: row.endTime,
        lunchHours: String(row.lunchHours ?? 0),
        // A stored lunch of 0 means nothing was deducted for that day.
        deductLunch: (row.lunchHours ?? 0) > 0,
      },
    ]),
  );
}

const BLANK_ROW: EditableRow = { startTime: '', endTime: '', lunchHours: '0', deductLunch: false };

/** Lunch hours that actually count against the day. */
function effectiveLunch(edit: EditableRow): number {
  return edit.deductLunch ? Number(edit.lunchHours) || 0 : 0;
}

function DailyTab() {
  const [date, setDate] = useState(toDateInput());
  const [edits, setEdits] = useState<Record<string, EditableRow>>({});
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [filterTerm, setFilterTerm] = useState('');
  const [isPending, startTransition] = useTransition();
  /** Employees whose rows will be written when saving. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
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
        row.name.toLowerCase().includes(needle) ||
        row.code.toLowerCase().includes(needle) ||
        (row.role ?? '').toLowerCase().includes(needle),
    );
  }, [rows, filterTerm]);

  function handleSearchChange(value: string) {
    setSearch(value);
    startTransition(() => setFilterTerm(value));
  }

  function update(employeeId: string, patch: Partial<EditableRow>) {
    setEdits((prev) => ({
      ...prev,
      [employeeId]: { ...DEFAULT_SHIFT, ...prev[employeeId], ...patch },
    }));
  }

  function toggleRow(employeeId: string, checked: boolean) {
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
        next[row.employeeId] = { ...bulk };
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
      {/* Single header: date, search, bulk entry and every action on one bar. */}
      <div className="flex shrink-0 flex-wrap items-end gap-3 border-b p-4">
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
              className="w-[10.5rem] pl-8"
            />
          </div>
        </div>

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
              placeholder="Name, code or role…"
              className="w-[13rem] pl-8"
            />
            {isPending && (
              <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>
        </div>

        <div className="h-9 w-px bg-border" aria-hidden />

        <div className="space-y-1.5">
          <Label htmlFor="bulk-start" className="text-xs text-muted-foreground">
            Start time
          </Label>
          <Input
            id="bulk-start"
            type="time"
            value={bulk.startTime}
            onChange={(event) => setBulk((prev) => ({ ...prev, startTime: event.target.value }))}
            className="w-[8.5rem]"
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
            className="w-[8.5rem]"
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
            className="w-[6rem]"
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
          className="h-9"
          onClick={() => applyBulk(false)}
          disabled={loading || selectedVisible.length === 0}
          title={`Apply ${bulk.startTime}–${bulk.endTime} to the selected rows`}
        >
          <Wand2 className="h-4 w-4" />
          Apply ({selectedVisible.length})
        </Button>

        <div className="ml-auto flex flex-wrap items-end gap-2">
          <span className="flex h-9 items-center whitespace-nowrap text-sm text-muted-foreground">
            {selected.size} selected ·{' '}
            {computeWorkingHours(bulk.startTime, bulk.endTime, effectiveLunch(bulk)).toFixed(2)} hr
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            onClick={clearSelected}
            disabled={loading || selectedVisible.length === 0}
          >
            <Eraser className="h-4 w-4" />
            Clear
          </Button>
          <Button
            className="h-9"
            size="sm"
            onClick={saveSelected}
            disabled={saving || loading || selected.size === 0 || !dirty}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save ({selected.size})
          </Button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton columns={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : rows.length === 0 ? (
        <EmptyState title="No active employees" description="Add employees before recording attendance." />
      ) : visibleRows.length === 0 ? (
        <EmptyState title="No matching employees" description={`Nothing matches “${search}”.`} />
      ) : (
        <Table containerClassName="min-h-0 flex-1">
          <TableHeader className="sticky top-0 z-20 bg-card">
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allVisibleSelected}
                  onCheckedChange={(checked) => toggleVisible(checked === true)}
                  aria-label="Select all listed employees"
                />
              </TableHead>
              <TableHead className="w-[6.5rem]">Code</TableHead>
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
                <TableRow key={row.employeeId} className={cn(!isSelected && 'opacity-60')}>
                  <TableCell>
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={(checked) => toggleRow(row.employeeId, checked === true)}
                      aria-label={`Select ${row.name}`}
                    />
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{row.code}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <p className="truncate font-medium">{row.name}</p>
                      {row.status === 'INACTIVE' && <Badge variant="secondary">Inactive</Badge>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Input
                      type="time"
                      value={edit.startTime}
                      disabled={!isSelected}
                      onChange={(event) => update(row.employeeId, { startTime: event.target.value })}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      type="time"
                      value={edit.endTime}
                      disabled={!isSelected}
                      onChange={(event) => update(row.employeeId, { endTime: event.target.value })}
                    />
                  </TableCell>
                  <TableCell className="text-center">
                    <Checkbox
                      checked={edit.deductLunch}
                      disabled={!isSelected}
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
                      disabled={!isSelected || !edit.deductLunch}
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
              <TableCell colSpan={7}>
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

function MonthlyTab() {
  const { month, year, setMonthYear } = useMonthState();

  const { data, loading, error, refetch } = useApiQuery<MonthlyAttendanceResponse>(
    (signal) => api.get<MonthlyAttendanceResponse>('/attendance/monthly', { month, year }, signal),
    [month, year],
  );

  const days = useMemo(
    () => Array.from({ length: data?.daysInMonth ?? 31 }, (_, index) => index + 1),
    [data?.daysInMonth],
  );

  const rows = data?.employees ?? [];
  const grandTotal = rows.reduce((sum, row) => sum + row.totalHours, 0);

  return (
    <Card className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium">
            {monthLabel(month)} {year}
          </p>
          <p className="text-xs text-muted-foreground">Hours worked per day. Scroll sideways for all days.</p>
        </div>
        <MonthPicker month={month} year={year} onChange={setMonthYear} />
      </div>

      {loading ? (
        <TableSkeleton columns={8} />
      ) : error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing recorded" description="No attendance found for this month." />
      ) : (
        <Table containerClassName="min-h-0 flex-1">
          <TableHeader className="sticky top-0 z-20 bg-card">
            <TableRow>
              <TableHead className="sticky left-0 z-30 w-24 bg-card">Code</TableHead>
              <TableHead className="sticky left-24 z-30 min-w-[11rem] bg-card">Name</TableHead>
              {days.map((day) => (
                <TableHead key={day} className="w-12 px-0 text-center">
                  {day}
                </TableHead>
              ))}
              <TableHead className="w-16 px-3 text-right">Days</TableHead>
              <TableHead className="sticky right-0 z-30 w-24 bg-card px-3 text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.employeeId}>
                <TableCell className="sticky left-0 z-10 w-24 bg-card font-mono text-xs text-muted-foreground">
                  {row.code}
                </TableCell>
                <TableCell className="sticky left-24 z-10 bg-card">
                  <p className="truncate font-medium">{row.name}</p>
                </TableCell>
                {days.map((day) => {
                  const hours = row.days[String(day)] ?? 0;
                  return (
                    <TableCell
                      key={day}
                      className={cn(
                        'px-0 text-center text-xs tabular-nums',
                        hours > 0 ? 'font-medium' : 'text-muted-foreground/40',
                      )}
                      title={hours > 0 ? `${hours} hours on ${day} ${monthLabel(month)}` : 'Absent'}
                    >
                      {hours > 0 ? hours : '·'}
                    </TableCell>
                  );
                })}
                <TableCell className="text-right tabular-nums">{row.daysPresent}</TableCell>
                <TableCell className="sticky right-0 z-10 bg-card text-right font-semibold tabular-nums">
                  {row.totalHours.toFixed(2)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className="sticky left-0 bg-muted/50" colSpan={2}>
                {rows.length} employees
              </TableCell>
              <TableCell colSpan={days.length} />
              <TableCell />
              <TableCell className="sticky right-0 bg-muted/50 text-right font-semibold">
                {formatHours(grandTotal)}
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
      <PageHeader title="Attendance" description="Record daily hours and review the monthly grid." />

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
