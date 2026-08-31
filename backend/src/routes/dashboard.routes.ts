import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { scopedEmployeeId } from '../middleware/auth';
import { formatDateOnly, round2 } from '../utils/datetime';
import { asyncHandler } from '../utils/http';

const router = Router();

/**
 * Every dashboard card carries its own period, so there is no page-wide date
 * filter. A period is a single day, a whole calendar month or a whole calendar
 * year — never an arbitrary range, which keeps the buckets aligned with the
 * month/year keys the Salary table is stored under.
 */
const SCOPES = ['day', 'month', 'year'] as const;
type PeriodScope = (typeof SCOPES)[number];

const scopeField = z.enum(SCOPES).optional();
const dayField = z.coerce.number().int().min(1).max(31).optional();
const monthField = z.coerce.number().int().min(1).max(12).optional();
const yearField = z.coerce.number().int().min(1970).max(9999).optional();

interface Period {
  scope: PeriodScope;
  day: number;
  month: number;
  year: number;
  start: Date;
  endExclusive: Date;
}

/** Last valid day of the given 1-based month. */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function resolvePeriod(
  scope: PeriodScope | undefined,
  parts: { day?: number; month?: number; year?: number },
  now: Date,
  fallbackScope: PeriodScope = 'month',
): Period {
  const resolved = scope ?? fallbackScope;
  const year = parts.year ?? now.getUTCFullYear();
  const month = parts.month ?? now.getUTCMonth() + 1;
  // A day carried over from a longer month (31 → February) is clamped, not rejected.
  const day = Math.min(parts.day ?? now.getUTCDate(), daysInMonth(year, month));

  const start =
    resolved === 'day'
      ? new Date(Date.UTC(year, month - 1, day))
      : resolved === 'month'
        ? new Date(Date.UTC(year, month - 1, 1))
        : new Date(Date.UTC(year, 0, 1));

  const endExclusive =
    resolved === 'day'
      ? new Date(Date.UTC(year, month - 1, day + 1))
      : resolved === 'month'
        ? new Date(Date.UTC(year, month, 1))
        : new Date(Date.UTC(year + 1, 0, 1));

  return { scope: resolved, day, month, year, start, endExclusive };
}

/** The month/day/year fields worth echoing back, nulled where they don't apply. */
function describePeriod(period: Period) {
  return {
    scope: period.scope,
    day: period.scope === 'day' ? period.day : null,
    month: period.scope === 'year' ? null : period.month,
    year: period.year,
  };
}

/** "Jan" — the charts carry the year in their title, so the label omits it. */
function monthOnlyLabel(month: number): string {
  return new Date(Date.UTC(2000, month - 1, 1)).toLocaleString('en-US', {
    month: 'short',
    timeZone: 'UTC',
  });
}

/** Number of whole days in `period`. */
function dayCountOf(period: Period): number {
  return Math.round((period.endExclusive.getTime() - period.start.getTime()) / 86_400_000);
}

const summaryQuery = z.object({
  /** Attendance tiles and the "employees present" chart. Defaults to today. */
  attendanceScope: scopeField,
  attendanceDay: dayField,
  attendanceMonth: monthField,
  attendanceYear: yearField,
  /** Salary tiles; the Jan–Dec salary chart always covers `salaryYear`. */
  salaryScope: scopeField,
  salaryMonth: monthField,
  salaryYear: yearField,
});

/**
 * GET /api/dashboard/summary
 * Attendance and salary each take their own month/year period. Advance totals
 * are all-time on purpose — they are a running balance, not a period figure.
 */
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const query = summaryQuery.parse(req.query);
    const now = new Date();

    // Attendance answers "who is in today?" unless asked for a wider window.
    const attendancePeriod = resolvePeriod(
      query.attendanceScope,
      { day: query.attendanceDay, month: query.attendanceMonth, year: query.attendanceYear },
      now,
      'day',
    );
    const salaryPeriod = resolvePeriod(
      query.salaryScope === 'day' ? 'month' : query.salaryScope,
      { month: query.salaryMonth, year: query.salaryYear },
      now,
    );

    const today = new Date(`${formatDateOnly(now)}T00:00:00.000Z`);

    // A single-day tile still charts the month around it — one lone bar says
    // nothing about the trend the card is meant to show.
    const chartRange =
      attendancePeriod.scope === 'day'
        ? {
            start: new Date(Date.UTC(attendancePeriod.year, attendancePeriod.month - 1, 1)),
            endExclusive: new Date(Date.UTC(attendancePeriod.year, attendancePeriod.month, 1)),
          }
        : { start: attendancePeriod.start, endExclusive: attendancePeriod.endExclusive };

    // An employee account sees only its own figures; admins see everyone.
    const ownId = scopedEmployeeId(req);
    const scope = ownId ? { employeeId: ownId } : {};

    const [
      activeEmployees,
      inactiveEmployees,
      attendances,
      advanceGroups,
      salaries,
      presentToday,
      yearSalaries,
    ] = await Promise.all([
      prisma.employee.count({ where: { status: 'Y', ...(ownId ? { id: ownId } : {}) } }),
      prisma.employee.count({ where: { status: 'N', ...(ownId ? { id: ownId } : {}) } }),
      prisma.attendance.findMany({
        where: { date: { gte: chartRange.start, lt: chartRange.endExclusive }, ...scope },
        select: { employeeId: true, date: true, totalWorkingHours: true },
      }),
      // All-time advance totals, aggregated in the database rather than by
      // pulling every row back just to sum it.
      prisma.advance.groupBy({
        by: ['type'],
        where: scope,
        _sum: { amount: true },
        _count: { _all: true },
      }),
      prisma.salary.findMany({
        where: {
          year: salaryPeriod.year,
          ...(salaryPeriod.scope === 'month' ? { month: salaryPeriod.month } : {}),
          ...scope,
        },
        select: { month: true, year: true, netAmount: true, grossAmount: true, status: true },
      }),
      prisma.attendance.count({ where: { date: today, totalWorkingHours: { gt: 0 }, ...scope } }),
      prisma.salary.findMany({
        where: { year: salaryPeriod.year, ...scope },
        select: { month: true, netAmount: true, status: true },
      }),
    ]);

    // ---- Attendance ----
    // Tiles report the selected period; the chart may span more than that.
    const periodRows = attendances.filter(
      (row) => row.date >= attendancePeriod.start && row.date < attendancePeriod.endExclusive,
    );
    const totalHours = round2(periodRows.reduce((sum, row) => sum + row.totalWorkingHours, 0));
    const presentEmployees = new Set(
      periodRows.filter((row) => row.totalWorkingHours > 0).map((row) => row.employeeId),
    );

    // A day or a month is shown day by day; a year is shown month by month.
    const buckets = new Map<string, { label: string; present: number; hours: number }>();
    const daily = attendancePeriod.scope !== 'year';
    const chartDays = Math.round(
      (chartRange.endExclusive.getTime() - chartRange.start.getTime()) / 86_400_000,
    );

    if (daily) {
      for (let index = 0; index < chartDays; index += 1) {
        const day = new Date(chartRange.start.getTime() + index * 86_400_000);
        buckets.set(formatDateOnly(day), { label: String(day.getUTCDate()), present: 0, hours: 0 });
      }
      for (const row of attendances) {
        const bucket = buckets.get(formatDateOnly(row.date));
        if (!bucket) continue;
        if (row.totalWorkingHours > 0) bucket.present += 1;
        bucket.hours += row.totalWorkingHours;
      }
    } else {
      for (let month = 1; month <= 12; month += 1) {
        buckets.set(String(month), { label: monthOnlyLabel(month), present: 0, hours: 0 });
      }
      for (const row of attendances) {
        const bucket = buckets.get(String(row.date.getUTCMonth() + 1));
        if (!bucket) continue;
        if (row.totalWorkingHours > 0) bucket.present += 1;
        bucket.hours += row.totalWorkingHours;
      }
    }

    const attendanceSeries = [...buckets.entries()].map(([key, bucket]) => ({
      key,
      label: bucket.label,
      present: bucket.present,
      hours: round2(bucket.hours),
    }));

    // ---- Advances (all time — deliberately unfiltered) ----
    const advanceTotal = round2(
      advanceGroups.reduce((sum, group) => sum + (group._sum.amount ?? 0), 0),
    );
    const advanceCount = advanceGroups.reduce((sum, group) => sum + group._count._all, 0);
    const cashTotal = round2(advanceGroups.find((group) => group.type === 'CASH')?._sum.amount ?? 0);

    // ---- Salary ----
    const paid = salaries.filter((row) => row.status === 'PAID');
    const pending = salaries.filter((row) => row.status !== 'PAID');

    const salarySeries = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const rows = yearSalaries.filter((row) => row.month === month);
      return {
        month,
        year: salaryPeriod.year,
        label: monthOnlyLabel(month),
        netAmount: round2(rows.reduce((sum, row) => sum + row.netAmount, 0)),
        paidAmount: round2(
          rows.filter((row) => row.status === 'PAID').reduce((sum, row) => sum + row.netAmount, 0),
        ),
      };
    });

    res.json({
      employees: {
        active: activeEmployees,
        inactive: inactiveEmployees,
        total: activeEmployees + inactiveEmployees,
      },
      attendance: {
        ...describePeriod(attendancePeriod),
        granularity: daily ? 'day' : 'month',
        /** Month the chart covers when a single day is selected. */
        chartMonth: attendancePeriod.scope === 'day' ? attendancePeriod.month : null,
        totalHours,
        entries: periodRows.length,
        presentToday,
        presentInRange: presentEmployees.size,
        series: attendanceSeries,
      },
      advances: {
        scope: 'all-time' as const,
        total: advanceTotal,
        count: advanceCount,
        cashTotal,
        onlineTotal: round2(advanceTotal - cashTotal),
      },
      salary: {
        ...describePeriod(salaryPeriod),
        generatedCount: salaries.length,
        paidCount: paid.length,
        paidAmount: round2(paid.reduce((sum, row) => sum + row.netAmount, 0)),
        pendingCount: pending.length,
        pendingAmount: round2(pending.reduce((sum, row) => sum + row.netAmount, 0)),
        grossAmount: round2(salaries.reduce((sum, row) => sum + row.grossAmount, 0)),
        series: salarySeries,
      },
    });
  }),
);

const GROUP_BY = ['day', 'month', 'year', 'employee'] as const;
type GroupBy = (typeof GROUP_BY)[number];

const advanceChartQuery = z.object({
  groupBy: z.enum(GROUP_BY).optional(),
  scope: scopeField,
  day: dayField,
  month: monthField,
  year: yearField,
  /** Bars kept when grouping by employee — the rest are folded into "Others". */
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

/**
 * GET /api/dashboard/advance-chart?groupBy=day|month|year|employee
 *
 * The period each grouping implies:
 *   day      — the selected month, one bar per date
 *   month    — the selected year, Jan–Dec
 *   year     — every year on record, one bar each
 *   employee — the selected month or year, one bar per employee
 */
router.get(
  '/advance-chart',
  asyncHandler(async (req, res) => {
    const query = advanceChartQuery.parse(req.query);
    const now = new Date();
    const groupBy: GroupBy = query.groupBy ?? 'month';

    // Day buckets only stay readable inside one month, and Jan–Dec needs a year;
    // only the employee breakdown lets the caller pick the scope.
    const requestedScope: PeriodScope =
      groupBy === 'day' ? 'month' : groupBy === 'month' ? 'year' : (query.scope ?? 'year');
    const period = resolvePeriod(
      requestedScope,
      { day: query.day, month: query.month, year: query.year },
      now,
    );

    const ownId = scopedEmployeeId(req);
    const scope = ownId ? { employeeId: ownId } : {};
    const withinPeriod = {
      dateTime: { gte: period.start, lt: period.endExclusive },
      ...scope,
    };

    let series: { key: string; label: string; value: number; detail?: string }[] = [];
    let total = 0;
    let count = 0;

    if (groupBy === 'employee') {
      const groups = await prisma.advance.groupBy({
        by: ['employeeId'],
        where: withinPeriod,
        _sum: { amount: true },
        _count: { _all: true },
      });

      const employees = await prisma.employee.findMany({
        where: { id: { in: groups.map((group) => group.employeeId) } },
        select: { id: true, name: true },
      });
      const byId = new Map(employees.map((employee) => [employee.id, employee]));

      const ranked = groups
        .map((group) => ({
          id: group.employeeId,
          amount: round2(group._sum.amount ?? 0),
          entries: group._count._all,
        }))
        .sort((a, b) => b.amount - a.amount);

      total = round2(ranked.reduce((sum, row) => sum + row.amount, 0));
      count = ranked.reduce((sum, row) => sum + row.entries, 0);

      const limit = query.limit ?? 12;
      series = ranked.slice(0, limit).map((row) => {
        const employee = byId.get(row.id);
        return {
          key: String(row.id),
          label: employee?.name ?? `#${row.id}`,
          value: row.amount,
          detail: `${row.entries} ${row.entries === 1 ? 'entry' : 'entries'}`,
        };
      });

      const rest = ranked.slice(limit);
      if (rest.length) {
        series.push({
          key: 'others',
          label: `Others (${rest.length})`,
          value: round2(rest.reduce((sum, row) => sum + row.amount, 0)),
          detail: `${rest.length} more employees`,
        });
      }
    } else {
      const rows = await prisma.advance.findMany({
        where: groupBy === 'year' ? scope : withinPeriod,
        select: { amount: true, dateTime: true },
      });

      total = round2(rows.reduce((sum, row) => sum + row.amount, 0));
      count = rows.length;

      const buckets = new Map<string, { label: string; value: number; entries: number }>();

      if (groupBy === 'day') {
        for (let index = 0; index < dayCountOf(period); index += 1) {
          const day = new Date(period.start.getTime() + index * 86_400_000);
          buckets.set(formatDateOnly(day), {
            label: String(day.getUTCDate()),
            value: 0,
            entries: 0,
          });
        }
        for (const row of rows) {
          const bucket = buckets.get(formatDateOnly(row.dateTime));
          if (!bucket) continue;
          bucket.value += row.amount;
          bucket.entries += 1;
        }
      } else if (groupBy === 'month') {
        for (let month = 1; month <= 12; month += 1) {
          buckets.set(String(month), { label: monthOnlyLabel(month), value: 0, entries: 0 });
        }
        for (const row of rows) {
          const bucket = buckets.get(String(row.dateTime.getUTCMonth() + 1));
          if (!bucket) continue;
          bucket.value += row.amount;
          bucket.entries += 1;
        }
      } else {
        // Every year that actually has advances, oldest first.
        const years = [...new Set(rows.map((row) => row.dateTime.getUTCFullYear()))].sort(
          (a, b) => a - b,
        );
        for (const year of years) {
          buckets.set(String(year), { label: String(year), value: 0, entries: 0 });
        }
        for (const row of rows) {
          const bucket = buckets.get(String(row.dateTime.getUTCFullYear()));
          if (!bucket) continue;
          bucket.value += row.amount;
          bucket.entries += 1;
        }
      }

      series = [...buckets.entries()].map(([key, bucket]) => ({
        key,
        label: bucket.label,
        value: round2(bucket.value),
        detail: `${bucket.entries} ${bucket.entries === 1 ? 'entry' : 'entries'}`,
      }));
    }

    res.json({ groupBy, ...describePeriod(period), total, count, series });
  }),
);

export default router;
