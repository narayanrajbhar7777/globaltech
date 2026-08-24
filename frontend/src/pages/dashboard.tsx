import { ArrowUpRight, CalendarCheck, Clock, HandCoins, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart } from '@/components/bar-chart';
import { DateRangeFilter, monthRangeOf, type DateRange } from '@/components/date-range-filter';
import { PageHeader } from '@/components/page-header';
import { SegmentedControl } from '@/components/segmented-control';
import { StatCard } from '@/components/stat-card';
import { EmptyState, ErrorState } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiQuery } from '@/hooks/use-api-query';
import { api } from '@/lib/api';
import { formatDate, formatHours, formatMoney, formatMoneyCompact } from '@/lib/format';
import type { DashboardResponse } from '@/types';

type StatusFilter = 'ACTIVE' | 'INACTIVE' | 'ALL';

function ChartCard({
  title,
  description,
  loading,
  children,
  action,
}: {
  title: string;
  description: string;
  loading: boolean;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0 pb-4">
        <div>
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        {action}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex h-[180px] items-end gap-1">
            {Array.from({ length: 12 }).map((_, index) => (
              <Skeleton key={index} className="flex-1" style={{ height: `${25 + ((index * 17) % 70)}%` }} />
            ))}
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const [range, setRange] = useState<DateRange>(() => monthRangeOf());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ACTIVE');
  /** Drives the two Jan–Dec charts, independent of the date range above. */
  const [chartYear, setChartYear] = useState(() => new Date().getFullYear());

  const { data, loading, error, refetch } = useApiQuery<DashboardResponse>(
    (signal) =>
      api.get<DashboardResponse>(
        '/dashboard/summary',
        { from: range.from, to: range.to, chartYear },
        signal,
      ),
    [range.from, range.to, chartYear],
  );

  const currentYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: 6 }, (_, index) => currentYear + 1 - index);

  const yearPicker = (
    <Select value={String(chartYear)} onValueChange={(value) => setChartYear(Number(value))}>
      <SelectTrigger className="h-8 w-[5.5rem]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {yearOptions.map((year) => (
          <SelectItem key={year} value={String(year)}>
            {year}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const employees = data?.employees;
  const employeeCount =
    statusFilter === 'ACTIVE'
      ? (employees?.active ?? 0)
      : statusFilter === 'INACTIVE'
        ? (employees?.inactive ?? 0)
        : (employees?.total ?? 0);

  const statusLabel =
    statusFilter === 'ACTIVE' ? 'Active' : statusFilter === 'INACTIVE' ? 'Inactive' : 'All';

  const granularityNote =
    data?.range.granularity === 'day' ? 'One bar per day' : 'One bar per month';

  return (
    <div className="mx-auto flex h-full w-full max-w-7xl flex-col">
      <PageHeader
        title="Dashboard"
        description={
          data ? `${formatDate(data.range.from)} — ${formatDate(data.range.to)}` : 'Loading period…'
        }
      />

      <Card className="mb-4 shrink-0">
        <CardContent className="flex flex-col gap-4 p-4 xl:flex-row xl:items-end xl:justify-between">
          <DateRangeFilter value={range} onChange={setRange} />
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Employee status</p>
            <SegmentedControl<StatusFilter>
              label="Filter employees by status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'ACTIVE', label: 'Active', badge: employees?.active },
                { value: 'INACTIVE', label: 'Inactive', badge: employees?.inactive },
                { value: 'ALL', label: 'All', badge: employees?.total },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      {/* Only this region scrolls — the header and filters stay put. */}
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin pb-1 pr-1">
      {error ? (
        <Card>
          <ErrorState message={error} onRetry={refetch} />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={`${statusLabel} employees`}
              value={String(employeeCount)}
              hint={`${employees?.active ?? 0} active · ${employees?.inactive ?? 0} inactive`}
              icon={Users}
              loading={loading}
            />
            <StatCard
              label="Present in period"
              value={String(data?.attendance.presentInRange ?? 0)}
              hint={`${data?.attendance.presentToday ?? 0} present today · ${formatHours(data?.attendance.totalHours)}`}
              icon={CalendarCheck}
              tone="success"
              loading={loading}
            />
            <StatCard
              label="Advances"
              value={formatMoney(data?.advances.total)}
              hint={`${data?.advances.count ?? 0} entries · cash ${formatMoney(data?.advances.cashTotal)}`}
              icon={HandCoins}
              tone="warning"
              loading={loading}
            />
            <StatCard
              label="Salary paid"
              value={formatMoney(data?.salary.paidAmount)}
              hint={`${formatMoney(data?.salary.pendingAmount)} pending · ${data?.salary.generatedCount ?? 0} payslips`}
              icon={Wallet}
              loading={loading}
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <ChartCard
              title={`Net salary by month — ${chartYear}`}
              description="January to December, net payroll of generated payslips."
              loading={loading}
              action={
                <div className="flex items-center gap-1">
                  {yearPicker}
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/salary">
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              }
            >
              <BarChart
                data={(data?.salary.series ?? []).map((point) => ({
                  key: `${point.year}-${point.month}`,
                  label: point.label,
                  value: point.netAmount,
                  detail: `paid ${formatMoney(point.paidAmount)}`,
                }))}
                format={formatMoneyCompact}
                emptyMessage={`No salary generated in ${chartYear}.`}
              />
            </ChartCard>

            <ChartCard
              title={`Advances by month — ${chartYear}`}
              description="January to December, cash and online advances paid."
              loading={loading}
              action={
                <div className="flex items-center gap-1">
                  {yearPicker}
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/advances">
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              }
            >
              <BarChart
                data={(data?.advances.series ?? []).map((point) => ({
                  key: `${point.year}-${point.month}`,
                  label: point.label,
                  value: point.total,
                }))}
                format={formatMoneyCompact}
                emptyMessage={`No advances in ${chartYear}.`}
              />
            </ChartCard>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <ChartCard
                title="Employees present"
                description={`${granularityNote} across the selected period.`}
                loading={loading}
                action={
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/attendance">
                      Attendance
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </Button>
                }
              >
                <BarChart
                  data={(data?.attendance.series ?? []).map((point) => ({
                    key: point.key,
                    label: point.label,
                    value: point.present,
                    detail: formatHours(point.hours),
                  }))}
                  format={(value) => String(value)}
                  emptyMessage="No attendance recorded in this period."
                />
              </ChartCard>
            </div>

            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Recent advances</CardTitle>
                  <CardDescription>Latest payments, newest first.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                {loading || !data ? (
                  <div className="space-y-3">
                    {Array.from({ length: 4 }).map((_, index) => (
                      <Skeleton key={index} className="h-12 w-full" />
                    ))}
                  </div>
                ) : data.advances.recent.length === 0 ? (
                  <EmptyState title="No advances recorded" description="Advances you add will show here." />
                ) : (
                  <ul className="divide-y">
                    {data.advances.recent.map((advance) => (
                      <li key={advance.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <Link
                            to={`/advances/${advance.employeeId}`}
                            className="truncate text-sm font-medium underline-offset-4 hover:underline"
                          >
                            {advance.employee.name}
                          </Link>
                          <p className="truncate text-xs text-muted-foreground">
                            {advance.employee.code} · {formatDate(advance.dateTime)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant={advance.type === 'CASH' ? 'secondary' : 'default'}>
                            {advance.type}
                          </Badge>
                          <span className="text-sm font-semibold">{formatMoney(advance.amount)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Hours logged"
              value={formatHours(data?.attendance.totalHours)}
              hint={`${data?.attendance.entries ?? 0} attendance entries`}
              icon={Clock}
              loading={loading}
            />
            <StatCard
              label="Gross payroll"
              value={formatMoney(data?.salary.grossAmount)}
              hint="Before advance deductions"
              icon={Wallet}
              loading={loading}
            />
            <StatCard
              label="Online advances"
              value={formatMoney(data?.advances.onlineTotal)}
              hint={`Cash ${formatMoney(data?.advances.cashTotal)}`}
              icon={HandCoins}
              loading={loading}
            />
          </div>
        </>
      )}
      </div>
    </div>
  );
}
