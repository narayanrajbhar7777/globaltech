import { CheckCircle2, Clock, Loader2, Wallet, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { MonthPicker } from '@/components/month-picker';
import { PageHeader } from '@/components/page-header';
import { StatCard } from '@/components/stat-card';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { useApiQuery } from '@/hooks/use-api-query';
import { useIsMobile } from '@/hooks/use-media-query';
import { ApiError, api } from '@/lib/api';
import { formatHours, formatMoney, monthLabel } from '@/lib/format';
import { useMonthState } from '@/pages/use-month-state';
import type { SalaryRow, SalaryStatus, SalarySummaryResponse } from '@/types';

/** Net pay as the user currently has the row configured (before generating). */
function projectedNet(row: SalaryRow, deduct: boolean): number {
  return Math.round((row.grossAmount - (deduct ? row.advanceAmount : 0) + Number.EPSILON) * 100) / 100;
}

export default function SalaryPage() {
  const isMobile = useIsMobile();
  const { month, year, setMonthYear } = useMonthState();
  const [deductMap, setDeductMap] = useState<Record<number, boolean>>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [generating, setGenerating] = useState(false);
  const [statusBusy, setStatusBusy] = useState<number | null>(null);

  const { data, loading, error, refetch, setData } = useApiQuery<SalarySummaryResponse>(
    (signal) => api.get<SalarySummaryResponse>('/salary/summary', { month, year }, signal),
    [month, year],
  );

  const rows = useMemo(() => data?.rows ?? [], [data]);

  // Reset per-row choices whenever a new month loads.
  useEffect(() => {
    if (!data) return;
    const deducts: Record<number, boolean> = {};
    for (const row of data.rows) deducts[row.employeeId] = row.deductAdvance;
    setDeductMap(deducts);
    setSelected(
      new Set(data.rows.filter((row) => row.workingHours > 0 && row.salaryStatus !== 'PAID').map((row) => row.employeeId)),
    );
  }, [data]);

  const projectedTotals = useMemo(() => {
    return rows.reduce(
      (acc, row) => {
        const deduct = deductMap[row.employeeId] ?? row.deductAdvance;
        acc.hours += row.workingHours;
        acc.gross += row.grossAmount;
        acc.advances += deduct ? row.advanceAmount : 0;
        acc.net += projectedNet(row, deduct);
        return acc;
      },
      { hours: 0, gross: 0, advances: 0, net: 0 },
    );
  }, [rows, deductMap]);

  const allSelectable = rows.filter((row) => row.salaryStatus !== 'PAID');
  const allSelected = allSelectable.length > 0 && allSelectable.every((row) => selected.has(row.employeeId));

  function toggleRow(employeeId: number, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(employeeId);
      else next.delete(employeeId);
      return next;
    });
  }

  function toggleAll(checked: boolean) {
    setSelected(checked ? new Set(allSelectable.map((row) => row.employeeId)) : new Set());
  }

  async function handleGenerate() {
    const items = rows
      .filter((row) => selected.has(row.employeeId))
      .map((row) => ({
        employeeId: row.employeeId,
        deductAdvance: deductMap[row.employeeId] ?? row.deductAdvance,
      }));

    if (items.length === 0) {
      toast.error('Select at least one employee');
      return;
    }

    setGenerating(true);
    try {
      const response = await api.post<SalarySummaryResponse>('/salary/generate', { month, year, items });
      setData(response);
      const skipped = response.skipped?.length ?? 0;
      toast.success(
        `Generated ${response.generated ?? 0} payslip(s)${skipped ? `, skipped ${skipped} already paid` : ''}`,
      );
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not generate salary');
    } finally {
      setGenerating(false);
    }
  }

  async function updateStatus(row: SalaryRow, status: SalaryStatus) {
    if (!row.salaryId) return;
    setStatusBusy(row.salaryId);
    try {
      await api.put(`/salary/${row.salaryId}/status`, { status });
      toast.success(`${row.name} marked ${status === 'PAID' ? 'paid' : 'generated'}`);
      refetch();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update status');
    } finally {
      setStatusBusy(null);
    }
  }

  const paidTotal = rows
    .filter((row) => row.salaryStatus === 'PAID')
    .reduce((sum, row) => sum + row.netAmount, 0);
  const pendingTotal = rows
    .filter((row) => row.salaryStatus === 'GENERATED')
    .reduce((sum, row) => sum + row.netAmount, 0);

  return (
    <div className="mx-auto flex h-full w-full max-w-7xl flex-col">
      <PageHeader
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <MonthPicker month={month} year={year} onChange={setMonthYear} />
            <Button onClick={handleGenerate} disabled={generating || loading || selected.size === 0}>
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
              Generate salary ({selected.size})
            </Button>
          </div>
        }
      />

      <div className="mb-4 grid shrink-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Projected net"
          value={formatMoney(projectedTotals.net)}
          hint={`${formatHours(projectedTotals.hours)} across ${rows.length} employees`}
          icon={Wallet}
          loading={loading}
        />
        <StatCard
          label="Gross"
          value={formatMoney(projectedTotals.gross)}
          hint="Hours × hourly rate"
          icon={Wallet}
          loading={loading}
        />
        <StatCard
          label="Advances deducted"
          value={formatMoney(projectedTotals.advances)}
          hint="Only rows with deduction enabled"
          icon={Clock}
          tone="warning"
          loading={loading}
        />
        <StatCard
          label="Paid / pending"
          value={`${formatMoney(paidTotal)} / ${formatMoney(pendingTotal)}`}
          hint="Of generated payslips"
          icon={CheckCircle2}
          tone="success"
          loading={loading}
        />
      </div>

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {loading ? (
          <TableSkeleton columns={8} />
        ) : error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Nothing to calculate"
            description={`No active employees or attendance for ${monthLabel(month)} ${year}.`}
          />
        ) : isMobile ? (
          <>
            <div className="flex shrink-0 items-center gap-2 border-b p-3 text-sm">
              <Checkbox
                checked={allSelected}
                onCheckedChange={(checked) => toggleAll(checked === true)}
                aria-label="Select all employees"
              />
              <span className="text-muted-foreground">
                Select all · {selected.size} of {rows.length}
              </span>
            </div>
            <RecordCardList>
              {rows.map((row) => {
                const deduct = deductMap[row.employeeId] ?? row.deductAdvance;
                const isPaid = row.salaryStatus === 'PAID';
                const net = row.generated ? row.netAmount : projectedNet(row, deduct);
                return (
                  <RecordCard
                    key={row.employeeId}
                    title={row.name}
                    badge={
                      row.generated ? (
                        <Badge variant={isPaid ? 'success' : 'warning'}>
                          {isPaid ? 'Paid' : 'Pending'}
                        </Badge>
                      ) : (
                        <Badge variant="outline">Not generated</Badge>
                      )
                    }
                    value={formatMoney(net)}
                    valueLabel="Net"
                    leading={
                      <Checkbox
                        checked={selected.has(row.employeeId)}
                        disabled={isPaid}
                        onCheckedChange={(checked) => toggleRow(row.employeeId, checked === true)}
                        aria-label={`Select ${row.name}`}
                      />
                    }
                    fields={[
                      { label: 'Hours', value: row.workingHours.toFixed(2) },
                      { label: 'Days', value: row.daysPresent },
                      { label: 'Rate', value: formatMoney(row.rate) },
                      { label: 'Gross', value: formatMoney(row.grossAmount) },
                      {
                        label: 'Advances',
                        value: row.advanceAmount > 0 ? formatMoney(row.advanceAmount) : '—',
                      },
                    ]}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={deduct}
                          disabled={isPaid || row.advanceAmount === 0}
                          onCheckedChange={(checked) =>
                            setDeductMap((prev) => ({ ...prev, [row.employeeId]: checked === true }))
                          }
                          aria-label={`Deduct advances for ${row.name}`}
                        />
                        Deduct advances
                      </label>

                      {row.generated && row.salaryId && (
                        <Select
                          value={row.salaryStatus ?? 'GENERATED'}
                          onValueChange={(value) => void updateStatus(row, value as SalaryStatus)}
                          disabled={statusBusy === row.salaryId}
                        >
                          <SelectTrigger className="h-8 w-32">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="GENERATED">Pending</SelectItem>
                            <SelectItem value="PAID">Paid</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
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
                <TableHead className="w-10">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(checked) => toggleAll(checked === true)}
                    aria-label="Select all employees"
                  />
                </TableHead>
                <TableHead className="min-w-[11rem]">Name</TableHead>
                <TableHead className="text-right">Hours</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Gross</TableHead>
                <TableHead className="text-right">Advances</TableHead>
                <TableHead className="text-center">Deduct</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead className="w-[9.5rem]">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const deduct = deductMap[row.employeeId] ?? row.deductAdvance;
                const isPaid = row.salaryStatus === 'PAID';
                const net = row.generated ? row.netAmount : projectedNet(row, deduct);
                return (
                  <TableRow key={row.employeeId}>
                    <TableCell>
                      <Checkbox
                        checked={selected.has(row.employeeId)}
                        disabled={isPaid}
                        onCheckedChange={(checked) => toggleRow(row.employeeId, checked === true)}
                        aria-label={`Select ${row.name}`}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{row.name}</p>
                          <p className="text-xs text-muted-foreground">{row.daysPresent} days present</p>
                        </div>
                        {row.status === 'N' && <Badge variant="secondary">Inactive</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.workingHours.toFixed(2)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(row.rate)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(row.grossAmount)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {row.advanceAmount > 0 ? formatMoney(row.advanceAmount) : '—'}
                    </TableCell>
                    <TableCell className="text-center">
                      <Checkbox
                        checked={deduct}
                        disabled={isPaid || row.advanceAmount === 0}
                        onCheckedChange={(checked) =>
                          setDeductMap((prev) => ({ ...prev, [row.employeeId]: checked === true }))
                        }
                        aria-label={`Deduct advances for ${row.name}`}
                      />
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatMoney(net)}</TableCell>
                    <TableCell>
                      {row.generated && row.salaryId ? (
                        <Select
                          value={row.salaryStatus ?? 'GENERATED'}
                          onValueChange={(value) => void updateStatus(row, value as SalaryStatus)}
                          disabled={statusBusy === row.salaryId}
                        >
                          <SelectTrigger className="h-8">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="GENERATED">Pending</SelectItem>
                            <SelectItem value="PAID">Paid</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge variant="outline">Not generated</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2}>{rows.length} employees</TableCell>
                <TableCell className="text-right tabular-nums">{projectedTotals.hours.toFixed(2)}</TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums">{formatMoney(projectedTotals.gross)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatMoney(projectedTotals.advances)}
                </TableCell>
                <TableCell />
                <TableCell className="text-right font-semibold tabular-nums">
                  {formatMoney(projectedTotals.net)}
                </TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </Card>

      <p className="mt-3 shrink-0 text-xs text-muted-foreground">
        Amounts are recalculated on the server when you generate — gross = hours × hourly rate, net = gross
        minus deducted advances for the selected month. Payslips already marked <strong>Paid</strong> are
        skipped.
      </p>
    </div>
  );
}
