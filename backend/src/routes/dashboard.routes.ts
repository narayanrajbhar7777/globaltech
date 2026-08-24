import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { formatDateOnly, monthRange, parseDateOnly, round2 } from '../utils/datetime';
import { ApiError, asyncHandler } from '../utils/http';

const router = Router();

const querySchema = z.object({
  /** Explicit range wins over month/year. Both are inclusive dates. */
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(1970).max(9999).optional(),
  /** Year for the Jan–Dec salary and advance charts. Defaults to the range's end year. */
  chartYear: z.coerce.number().int().min(1970).max(9999).optional(),
});

/** Day buckets stay readable up to ~2 months; beyond that we group by month. */
const MAX_DAILY_BUCKETS = 62;

interface MonthKey {
  month: number;
  year: number;
}

function monthKeysBetween(start: Date, endExclusive: Date): MonthKey[] {
  const keys: MonthKey[] = [];
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  while (cursor < endExclusive) {
    keys.push({ month: cursor.getUTCMonth() + 1, year: cursor.getUTCFullYear() });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return keys.length ? keys : [{ month: start.getUTCMonth() + 1, year: start.getUTCFullYear() }];
}

/** "Jan" — used by the single-year charts where the year is already in the title. */
function monthOnlyLabel(month: number): string {
  return new Date(Date.UTC(2000, month - 1, 1)).toLocaleString('en-US', {
    month: 'short',
    timeZone: 'UTC',
  });
}

function monthShortLabel(key: MonthKey): string {
  return new Date(Date.UTC(key.year, key.month - 1, 1)).toLocaleString('en-US', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  });
}

/**
 * GET /api/dashboard/summary?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Falls back to ?month=&year=, then to the current month.
 * Every figure below is scoped to the resolved range.
 */
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const query = querySchema.parse(req.query);
    const now = new Date();

    let start: Date;
    let endExclusive: Date;

    if (query.from || query.to) {
      const fallbackStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      start = query.from ? parseDateOnly(query.from.slice(0, 10)) : fallbackStart;
      // `to` is inclusive, so push the boundary to the next midnight.
      const toDate = query.to ? parseDateOnly(query.to.slice(0, 10)) : new Date();
      endExclusive = new Date(
        Date.UTC(toDate.getUTCFullYear(), toDate.getUTCMonth(), toDate.getUTCDate() + 1),
      );
      if (endExclusive <= start) throw ApiError.badRequest('"to" must not be before "from"');
    } else {
      const month = query.month ?? now.getUTCMonth() + 1;
      const year = query.year ?? now.getUTCFullYear();
      ({ start, end: endExclusive } = monthRange(month, year));
    }

    const months = monthKeysBetween(start, endExclusive);
    const today = new Date(`${formatDateOnly(now)}T00:00:00.000Z`);

    // The two monthly charts always span a full calendar year, independent of
    // the date-range filter that drives the tiles and the attendance chart.
    const chartYear = query.chartYear ?? new Date(endExclusive.getTime() - 1).getUTCFullYear();
    const chartYearStart = new Date(Date.UTC(chartYear, 0, 1));
    const chartYearEnd = new Date(Date.UTC(chartYear + 1, 0, 1));

    const [
      activeEmployees,
      inactiveEmployees,
      attendances,
      advances,
      salaries,
      presentToday,
      recent,
      yearAdvances,
      yearSalaries,
    ] = await Promise.all([
        prisma.employee.count({ where: { status: 'ACTIVE' } }),
        prisma.employee.count({ where: { status: 'INACTIVE' } }),
        prisma.attendance.findMany({
          where: { date: { gte: start, lt: endExclusive } },
          select: { employeeId: true, date: true, totalWorkingHours: true },
        }),
        prisma.advance.findMany({
          where: { dateTime: { gte: start, lt: endExclusive } },
          select: { amount: true, dateTime: true, type: true },
        }),
        prisma.salary.findMany({
          where: { OR: months.map((key) => ({ month: key.month, year: key.year })) },
          select: { month: true, year: true, netAmount: true, grossAmount: true, status: true },
        }),
        prisma.attendance.count({ where: { date: today, totalWorkingHours: { gt: 0 } } }),
        prisma.advance.findMany({
          orderBy: { dateTime: 'desc' },
          take: 6,
          include: { employee: { select: { id: true, code: true, name: true } } },
        }),
        prisma.advance.findMany({
          where: { dateTime: { gte: chartYearStart, lt: chartYearEnd } },
          select: { amount: true, dateTime: true },
        }),
        prisma.salary.findMany({
          where: { year: chartYear },
          select: { month: true, netAmount: true, status: true },
        }),
      ]);

    // ---- Attendance ----
    const totalHours = round2(attendances.reduce((sum, row) => sum + row.totalWorkingHours, 0));
    const presentEmployees = new Set(
      attendances.filter((row) => row.totalWorkingHours > 0).map((row) => row.employeeId),
    );

    const dayCount = Math.round((endExclusive.getTime() - start.getTime()) / 86_400_000);
    const useDaily = dayCount <= MAX_DAILY_BUCKETS;

    const attendanceBuckets = new Map<string, { label: string; present: number; hours: number }>();
    if (useDaily) {
      for (let index = 0; index < dayCount; index += 1) {
        const day = new Date(start.getTime() + index * 86_400_000);
        const key = formatDateOnly(day);
        attendanceBuckets.set(key, {
          label: String(day.getUTCDate()),
          present: 0,
          hours: 0,
        });
      }
      for (const row of attendances) {
        const bucket = attendanceBuckets.get(formatDateOnly(row.date));
        if (!bucket) continue;
        if (row.totalWorkingHours > 0) bucket.present += 1;
        bucket.hours += row.totalWorkingHours;
      }
    } else {
      for (const key of months) {
        attendanceBuckets.set(`${key.year}-${key.month}`, {
          label: monthShortLabel(key),
          present: 0,
          hours: 0,
        });
      }
      for (const row of attendances) {
        const bucket = attendanceBuckets.get(`${row.date.getUTCFullYear()}-${row.date.getUTCMonth() + 1}`);
        if (!bucket) continue;
        if (row.totalWorkingHours > 0) bucket.present += 1;
        bucket.hours += row.totalWorkingHours;
      }
    }

    const attendanceSeries = [...attendanceBuckets.entries()].map(([key, bucket]) => ({
      key,
      label: bucket.label,
      present: bucket.present,
      hours: round2(bucket.hours),
    }));

    // ---- Advances ----
    const advanceTotal = round2(advances.reduce((sum, row) => sum + row.amount, 0));
    const cashTotal = round2(
      advances.filter((row) => row.type === 'CASH').reduce((sum, row) => sum + row.amount, 0),
    );

    // Jan–Dec of the chart year, so every month has a bar even at zero.
    const advanceByMonth = new Array<number>(12).fill(0);
    for (const row of yearAdvances) {
      advanceByMonth[row.dateTime.getUTCMonth()] += row.amount;
    }
    const advanceSeries = advanceByMonth.map((total, index) => ({
      month: index + 1,
      year: chartYear,
      label: monthOnlyLabel(index + 1),
      total: round2(total),
    }));

    // ---- Salary ----
    const paid = salaries.filter((row) => row.status === 'PAID');
    const pending = salaries.filter((row) => row.status !== 'PAID');

    const salarySeries = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const rows = yearSalaries.filter((row) => row.month === month);
      return {
        month,
        year: chartYear,
        label: monthOnlyLabel(month),
        netAmount: round2(rows.reduce((sum, row) => sum + row.netAmount, 0)),
        paidAmount: round2(
          rows.filter((row) => row.status === 'PAID').reduce((sum, row) => sum + row.netAmount, 0),
        ),
      };
    });

    res.json({
      range: {
        from: formatDateOnly(start),
        to: formatDateOnly(new Date(endExclusive.getTime() - 86_400_000)),
        days: dayCount,
        granularity: useDaily ? 'day' : 'month',
      },
      chartYear,
      employees: {
        active: activeEmployees,
        inactive: inactiveEmployees,
        total: activeEmployees + inactiveEmployees,
      },
      attendance: {
        totalHours,
        entries: attendances.length,
        presentToday,
        presentInRange: presentEmployees.size,
        series: attendanceSeries,
      },
      advances: {
        total: advanceTotal,
        count: advances.length,
        cashTotal,
        onlineTotal: round2(advanceTotal - cashTotal),
        recent,
        series: advanceSeries,
      },
      salary: {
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

export default router;
