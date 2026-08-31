import { FileText, HandCoins, Plus, Search, Loader2 } from 'lucide-react';
import { useMemo, useState, useTransition } from 'react';
import { Link } from 'react-router-dom';
import { AdvanceDialog } from '@/components/advance-dialog';
import { MonthPicker } from '@/components/month-picker';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useIsMobile } from '@/hooks/use-media-query';
import { api } from '@/lib/api';
import { formatDateTime, formatMoney, monthLabel } from '@/lib/format';
import { useMonthState } from '@/pages/use-month-state';
import type { AdvanceSummaryRow, Employee } from '@/types';

export default function AdvancesPage() {
  const isMobile = useIsMobile();
  const { month, year, setMonthYear } = useMonthState();
  const [allMonths, setAllMonths] = useState(true);
  const [search, setSearch] = useState('');
  const [instantFilter, setInstantFilter] = useState('');
  const [isPending, startTransition] = useTransition();
  const debouncedSearch = useDebouncedValue(search, 300);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogEmployeeId, setDialogEmployeeId] = useState<number | undefined>(undefined);

  const employeesQuery = useApiQuery<Employee[]>(
    (signal) => api.get<Employee[]>('/employees', { status: 'Y' }, signal),
    [],
  );

  const { data, loading, error, refetch, fetching } = useApiQuery<AdvanceSummaryRow[]>(
    (signal) =>
      api.get<AdvanceSummaryRow[]>(
        '/advances/summary',
        {
          search: debouncedSearch || undefined,
          month: allMonths ? undefined : month,
          year: allMonths ? undefined : year,
        },
        signal,
      ),
    [debouncedSearch, month, year, allMonths],
  );

  const rows = useMemo(() => {
    const all = data ?? [];
    const needle = instantFilter.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((row) => row.name.toLowerCase().includes(needle));
  }, [data, instantFilter]);

  const total = rows.reduce((sum, row) => sum + row.totalAmount, 0);
  const entries = rows.reduce((sum, row) => sum + row.count, 0);

  function handleSearchChange(value: string) {
    setSearch(value);
    startTransition(() => setInstantFilter(value));
  }

  function openAddFor(employeeId?: number) {
    setDialogEmployeeId(employeeId);
    setDialogOpen(true);
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col">
      <PageHeader
        actions={
          <Button onClick={() => openAddFor(undefined)} disabled={(employeesQuery.data?.length ?? 0) === 0}>
            <Plus className="h-4 w-4" />
            New advance
          </Button>
        }
      />

      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Search by employee name…"
              className="pl-9"
            />
            {(fetching || isPending) && (
              <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>

          <div className={allMonths ? 'pointer-events-none opacity-50' : undefined}>
            <MonthPicker month={month} year={year} onChange={setMonthYear} />
          </div>

          <Button
            variant={allMonths ? 'default' : 'outline'}
            size="sm"
            onClick={() => setAllMonths((prev) => !prev)}
          >
            {allMonths ? 'All time' : `${monthLabel(month)} ${year}`}
          </Button>
        </div>

        {loading ? (
          <TableSkeleton columns={4} />
        ) : error ? (
          <ErrorState message={error} onRetry={refetch} />
        ) : rows.length === 0 ? (
          <EmptyState title="No employees found" description="Add employees before recording advances." />
        ) : isMobile ? (
          <RecordCardList>
            {rows.map((row) => (
              <RecordCard
                key={row.employeeId}
                title={row.name}
                badge={row.status === 'N' ? <Badge variant="secondary">Inactive</Badge> : undefined}
                value={formatMoney(row.totalAmount)}
                valueLabel="Total"
                fields={[
                  { label: 'Entries', value: row.count },
                  { label: 'Last advance', value: row.lastDate ? formatDateTime(row.lastDate) : '—' },
                ]}
                actions={
                  <>
                    <Button size="sm" variant="outline" onClick={() => openAddFor(row.employeeId)}>
                      <HandCoins className="h-4 w-4" />
                      Add amount
                    </Button>
                    <Button size="sm" variant="ghost" asChild>
                      <Link to={`/advances/${row.employeeId}`}>
                        <FileText className="h-4 w-4" />
                        Report
                      </Link>
                    </Button>
                  </>
                }
              />
            ))}
          </RecordCardList>
        ) : (
          <Table containerClassName="min-h-0 flex-1">
            <TableHeader className="sticky top-0 z-20 bg-card">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Total amount</TableHead>
                <TableHead className="w-[12rem]">Last advance</TableHead>
                <TableHead className="w-[15rem] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.employeeId}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{row.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {row.count} {row.count === 1 ? 'entry' : 'entries'}
                          {row.role ? ` · ${row.role}` : ''}
                        </p>
                      </div>
                      {row.status === 'N' && <Badge variant="secondary">Inactive</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <span
                      className={
                        row.totalAmount > 0
                          ? 'font-semibold tabular-nums'
                          : 'tabular-nums text-muted-foreground'
                      }
                    >
                      {formatMoney(row.totalAmount)}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {row.lastDate ? formatDateTime(row.lastDate) : '—'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => openAddFor(row.employeeId)}>
                        <HandCoins className="h-4 w-4" />
                        Add amount
                      </Button>
                      <Button size="sm" variant="ghost" asChild>
                        <Link to={`/advances/${row.employeeId}`}>
                          <FileText className="h-4 w-4" />
                          Report
                        </Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>
                  {rows.length} employees · {entries} entries
                </TableCell>
                <TableCell className="text-right font-semibold">{formatMoney(total)}</TableCell>
                <TableCell colSpan={2} />
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </Card>

      <AdvanceDialog
        open={dialogOpen}
        advance={null}
        employees={employeesQuery.data ?? []}
        lockedEmployeeId={dialogEmployeeId}
        onOpenChange={setDialogOpen}
        onSaved={refetch}
      />
    </div>
  );
}
