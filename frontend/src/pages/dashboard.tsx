import { ArrowUpRight, CalendarCheck, HandCoins, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, HorizontalBarChart } from '@/components/bar-chart';
import { ChartSettingsDialog } from '@/components/chart-settings-dialog';
import { PageHeader } from '@/components/page-header';
import {
  PeriodPicker,
  currentPeriod,
  periodLabel,
  type Period,
} from '@/components/period-picker';
import { SegmentedControl } from '@/components/segmented-control';
import { StatCard } from '@/components/stat-card';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useApiQuery } from '@/hooks/use-api-query';
import { useChartColors } from '@/hooks/use-chart-colors';
import { useIsMobile } from '@/hooks/use-media-query';
import { api } from '@/lib/api';
import { formatHours, formatMoney, formatMoneyCompact } from '@/lib/format';
import type { AdvanceChartGroupBy, AdvanceChartResponse, DashboardResponse } from '@/types';

/** Y = active, N = inactive, ALL = both. */
type StatusFilter = 'Y' | 'N' | 'ALL';

const ADVANCE_GROUPINGS: { value: AdvanceChartGroupBy; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'employee', label: 'Employee' },
];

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
      <CardHeader className="flex-col items-start gap-3 space-y-0 pb-4 sm:flex-row sm:items-start sm:justify-between">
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
  const isMobile = useIsMobile();
  const { colors, setColor, reset: resetColors } = useChartColors();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('Y');
  /** Each card owns its period — the page has no shared date filter. */
  const [attendancePeriod, setAttendancePeriod] = useState<Period>(() => currentPeriod('day'));
  const [salaryPeriod, setSalaryPeriod] = useState<Period>(() => currentPeriod());
  const [advanceGroupBy, setAdvanceGroupBy] = useState<AdvanceChartGroupBy>('month');
  const [advancePeriod, setAdvancePeriod] = useState<Period>(() => currentPeriod());

  const { data, loading, error, refetch } = useApiQuery<DashboardResponse>(
    (signal) =>
      api.get<DashboardResponse>(
        '/dashboard/summary',
        {
          attendanceScope: attendancePeriod.scope,
          attendanceDay: attendancePeriod.day,
          attendanceMonth: attendancePeriod.month,
          attendanceYear: attendancePeriod.year,
          salaryScope: salaryPeriod.scope,
          salaryMonth: salaryPeriod.month,
          salaryYear: salaryPeriod.year,
        },
        signal,
      ),
    [
      attendancePeriod.scope,
      attendancePeriod.day,
      attendancePeriod.month,
      attendancePeriod.year,
      salaryPeriod.scope,
      salaryPeriod.month,
      salaryPeriod.year,
    ],
  );

  const {
    data: advanceChart,
    loading: advanceChartLoading,
    error: advanceChartError,
    refetch: refetchAdvanceChart,
  } = useApiQuery<AdvanceChartResponse>(
    (signal) =>
      api.get<AdvanceChartResponse>(
        '/dashboard/advance-chart',
        {
          groupBy: advanceGroupBy,
          scope: advancePeriod.scope,
          day: advancePeriod.day,
          month: advancePeriod.month,
          year: advancePeriod.year,
        },
        signal,
      ),
    [
      advanceGroupBy,
      advancePeriod.scope,
      advancePeriod.day,
      advancePeriod.month,
      advancePeriod.year,
    ],
  );

  const employees = data?.employees;
  const employeeCount =
    statusFilter === 'Y'
      ? (employees?.active ?? 0)
      : statusFilter === 'N'
        ? (employees?.inactive ?? 0)
        : (employees?.total ?? 0);

  const statusLabel = statusFilter === 'Y' ? 'Active' : statusFilter === 'N' ? 'Inactive' : 'All';

  const attendanceLabel = periodLabel(attendancePeriod);
  const salaryLabel = periodLabel(salaryPeriod);
  // A single day is charted in the context of its month, so the chart's own
  // title has to name the month rather than the day.
  const attendanceChartLabel =
    attendancePeriod.scope === 'day'
      ? periodLabel({ ...attendancePeriod, scope: 'month' })
      : attendanceLabel;

  // Day charts need a single month; Jan–Dec and all-years charts pick their own.
  // The employee breakdown is free to narrow all the way down to one date.
  const advancePickerMode =
    advanceGroupBy === 'day' ? 'month' : advanceGroupBy === 'month' ? 'year' : 'day-month-year';
  const advanceChartCaption =
    advanceGroupBy === 'year'
      ? 'Every year on record'
      : advanceGroupBy === 'month'
        ? `January to December ${advancePeriod.year}`
        : `${periodLabel(advancePeriod)} · ${advanceGroupBy === 'day' ? 'one bar per date' : 'one bar per employee'}`;

  return (
    <div className="mx-auto flex h-full w-full max-w-7xl flex-col">
      <PageHeader
        className="mb-3"
        actions={
          <ChartSettingsDialog colors={colors} onChange={setColor} onReset={resetColors} />
        }
      />

      {/* Only this region scrolls — the app header stays put. */}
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
                footer={
                  <SegmentedControl<StatusFilter>
                    label="Filter employees by status"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    className="w-full"
                    options={[
                      { value: 'Y', label: 'Active' },
                      { value: 'N', label: 'Inactive' },
                      { value: 'ALL', label: 'All' },
                    ]}
                  />
                }
              />
              <StatCard
                label={`Present · ${attendanceLabel}`}
                value={String(data?.attendance.presentInRange ?? 0)}
                hint={`${formatHours(data?.attendance.totalHours)} · ${data?.attendance.entries ?? 0} entries`}
                icon={CalendarCheck}
                tone="success"
                loading={loading}
                footer={
                  <PeriodPicker
                    label="Attendance period"
                    mode="day-month-year"
                    value={attendancePeriod}
                    onChange={setAttendancePeriod}
                  />
                }
              />
              <StatCard
                label="Advances · all time"
                value={formatMoney(data?.advances.total)}
                hint={`${data?.advances.count ?? 0} entries · cash ${formatMoney(data?.advances.cashTotal)}`}
                icon={HandCoins}
                tone="warning"
                loading={loading}
              />
              <StatCard
                label={`Salary paid · ${salaryLabel}`}
                value={formatMoney(data?.salary.paidAmount)}
                hint={`${formatMoney(data?.salary.pendingAmount)} pending · ${data?.salary.generatedCount ?? 0} payslips`}
                icon={Wallet}
                loading={loading}
                footer={
                  <PeriodPicker
                    label="Salary period"
                    value={salaryPeriod}
                    onChange={setSalaryPeriod}
                  />
                }
              />
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <ChartCard
                title={`Net salary by month — ${salaryPeriod.year}`}
                description="January to December, net payroll of generated payslips."
                loading={loading}
                action={
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/salary">
                      Salary
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </Button>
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
                  height={isMobile ? 150 : 180}
                  labelEvery={isMobile ? 3 : 1}
                  color={colors.salary}
                  emptyMessage={`No salary generated in ${salaryPeriod.year}.`}
                />
              </ChartCard>

              <ChartCard
                title={`Employees present — ${attendanceChartLabel}`}
                description={
                  attendancePeriod.scope === 'year'
                    ? 'One bar per month.'
                    : 'One bar per day of the month.'
                }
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
                  height={isMobile ? 150 : 180}
                  color={colors.attendance}
                  emptyMessage="No attendance recorded in this period."
                />
              </ChartCard>
            </div>

            <div className="mt-4">
                <Card>
                  <CardHeader className="flex-col items-start gap-3 space-y-0 pb-4">
                    <div className="flex w-full flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <CardTitle className="text-base">Advance amounts</CardTitle>
                        <CardDescription>
                          {advanceChartCaption}
                          {advanceChart ? ` · ${formatMoney(advanceChart.total)} total` : ''}
                        </CardDescription>
                      </div>
                      <Button asChild variant="ghost" size="sm" className="shrink-0">
                        <Link to="/advances">
                          Advances
                          <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </Button>
                    </div>
                    <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <SegmentedControl<AdvanceChartGroupBy>
                        label="Group advances by"
                        value={advanceGroupBy}
                        onChange={setAdvanceGroupBy}
                        options={ADVANCE_GROUPINGS}
                      />
                      {advanceGroupBy !== 'year' && (
                        <PeriodPicker
                          label="Advance chart period"
                          mode={advancePickerMode}
                          value={advancePeriod}
                          onChange={setAdvancePeriod}
                        />
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    {advanceChartError ? (
                      <ErrorState message={advanceChartError} onRetry={refetchAdvanceChart} />
                    ) : advanceChartLoading ? (
                      <div className="flex h-[180px] items-end gap-1">
                        {Array.from({ length: 12 }).map((_, index) => (
                          <Skeleton
                            key={index}
                            className="flex-1"
                            style={{ height: `${25 + ((index * 23) % 70)}%` }}
                          />
                        ))}
                      </div>
                    ) : advanceGroupBy === 'employee' ? (
                      <HorizontalBarChart
                        data={advanceChart?.series ?? []}
                        format={formatMoney}
                        height={isMobile ? 180 : 200}
                        color={colors.advances}
                        emptyMessage="No advances in this period."
                      />
                    ) : (
                      <BarChart
                        data={advanceChart?.series ?? []}
                        format={formatMoneyCompact}
                        height={isMobile ? 150 : 180}
                        labelEvery={isMobile && advanceGroupBy === 'day' ? 5 : undefined}
                        color={colors.advances}
                        emptyMessage="No advances in this period."
                      />
                    )}
                  </CardContent>
                </Card>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
