import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import {
  computeWorkingHours,
  daysInMonth,
  formatDateOnly,
  monthRange,
  parseDateOnly,
  round2,
} from '../utils/datetime';
import { ApiError, asyncHandler } from '../utils/http';

const router = Router();

const dateQuerySchema = z.object({ date: z.string().trim().min(1, 'date is required') });

const monthQuerySchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(1970).max(9999),
});

const blankToNull = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    const trimmed = typeof value === 'string' ? value.trim() : value;
    return trimmed ? trimmed : null;
  });

const dailyRecordSchema = z.object({
  employeeId: z.string().trim().min(1),
  startTime: blankToNull,
  endTime: blankToNull,
  lunchHours: z.coerce.number().min(0).max(24).default(0),
});

const saveDailySchema = z.object({
  date: z.string().trim().min(1, 'date is required'),
  records: z.array(dailyRecordSchema).min(1, 'At least one record is required'),
});

/** Employees to show on a given day: everyone active, plus anyone already marked that day. */
async function rosterForDate(date: Date) {
  return prisma.employee.findMany({
    where: {
      OR: [{ status: 'ACTIVE' }, { attendances: { some: { date } } }],
    },
    orderBy: { code: 'asc' },
    select: {
      id: true,
      code: true,
      name: true,
      role: true,
      status: true,
      hourlyRate: true,
      attendances: {
        where: { date },
        select: {
          id: true,
          startTime: true,
          endTime: true,
          lunchHours: true,
          totalWorkingHours: true,
        },
      },
    },
  });
}

function toDailyRows(roster: Awaited<ReturnType<typeof rosterForDate>>) {
  return roster.map((employee) => {
    const attendance = employee.attendances[0];
    return {
      employeeId: employee.id,
      code: employee.code,
      name: employee.name,
      role: employee.role,
      status: employee.status,
      hourlyRate: employee.hourlyRate,
      attendanceId: attendance?.id ?? null,
      startTime: attendance?.startTime ?? '',
      endTime: attendance?.endTime ?? '',
      lunchHours: attendance?.lunchHours ?? 0,
      totalWorkingHours: attendance?.totalWorkingHours ?? 0,
    };
  });
}

/** GET /api/attendance/daily?date=YYYY-MM-DD */
router.get(
  '/daily',
  asyncHandler(async (req, res) => {
    const { date } = dateQuerySchema.parse(req.query);
    const day = parseDateOnly(date.slice(0, 10));
    const roster = await rosterForDate(day);
    res.json({ date: formatDateOnly(day), records: toDailyRows(roster) });
  }),
);

/**
 * POST /api/attendance/daily
 * Upserts one day for many employees at once. A row with an empty start or end
 * time clears that employee's attendance for the day.
 */
router.post(
  '/daily',
  asyncHandler(async (req, res) => {
    const { date, records } = saveDailySchema.parse(req.body);
    const day = parseDateOnly(date.slice(0, 10));

    const ids = [...new Set(records.map((record) => record.employeeId))];
    const known = await prisma.employee.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (known.length !== ids.length) {
      const knownIds = new Set(known.map((employee) => employee.id));
      throw ApiError.badRequest('Unknown employee id(s) in payload', {
        unknown: ids.filter((id) => !knownIds.has(id)),
      });
    }

    const toClear: string[] = [];
    const toUpsert: { employeeId: string; startTime: string; endTime: string; lunchHours: number; total: number }[] =
      [];

    for (const record of records) {
      if (!record.startTime || !record.endTime) {
        toClear.push(record.employeeId);
        continue;
      }
      toUpsert.push({
        employeeId: record.employeeId,
        startTime: record.startTime,
        endTime: record.endTime,
        lunchHours: record.lunchHours,
        total: computeWorkingHours(record.startTime, record.endTime, record.lunchHours),
      });
    }

    await prisma.$transaction([
      ...(toClear.length
        ? [prisma.attendance.deleteMany({ where: { date: day, employeeId: { in: toClear } } })]
        : []),
      ...toUpsert.map((record) =>
        prisma.attendance.upsert({
          where: { employeeId_date: { employeeId: record.employeeId, date: day } },
          create: {
            employeeId: record.employeeId,
            date: day,
            startTime: record.startTime,
            endTime: record.endTime,
            lunchHours: record.lunchHours,
            totalWorkingHours: record.total,
          },
          update: {
            startTime: record.startTime,
            endTime: record.endTime,
            lunchHours: record.lunchHours,
            totalWorkingHours: record.total,
          },
        }),
      ),
    ]);

    const roster = await rosterForDate(day);
    res.json({
      date: formatDateOnly(day),
      saved: toUpsert.length,
      cleared: toClear.length,
      records: toDailyRows(roster),
    });
  }),
);

/**
 * GET /api/attendance/monthly?month=MM&year=YYYY
 * Day-by-day grid plus per employee totals and days present.
 */
router.get(
  '/monthly',
  asyncHandler(async (req, res) => {
    const { month, year } = monthQuerySchema.parse(req.query);
    const { start, end } = monthRange(month, year);

    const [employees, attendances] = await Promise.all([
      prisma.employee.findMany({
        where: {
          OR: [{ status: 'ACTIVE' }, { attendances: { some: { date: { gte: start, lt: end } } } }],
        },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true, role: true, status: true, hourlyRate: true },
      }),
      prisma.attendance.findMany({
        where: { date: { gte: start, lt: end } },
        select: { employeeId: true, date: true, totalWorkingHours: true },
      }),
    ]);

    const byEmployee = new Map<string, Record<number, number>>();
    for (const attendance of attendances) {
      const day = attendance.date.getUTCDate();
      const days = byEmployee.get(attendance.employeeId) ?? {};
      days[day] = round2((days[day] ?? 0) + attendance.totalWorkingHours);
      byEmployee.set(attendance.employeeId, days);
    }

    const rows = employees.map((employee) => {
      const days = byEmployee.get(employee.id) ?? {};
      const values = Object.values(days);
      return {
        employeeId: employee.id,
        code: employee.code,
        name: employee.name,
        role: employee.role,
        status: employee.status,
        hourlyRate: employee.hourlyRate,
        days,
        totalHours: round2(values.reduce((sum, hours) => sum + hours, 0)),
        daysPresent: values.filter((hours) => hours > 0).length,
      };
    });

    res.json({ month, year, daysInMonth: daysInMonth(month, year), employees: rows });
  }),
);

/** GET /api/attendance?employeeId=&from=&to= */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = z
      .object({
        employeeId: z.string().trim().optional(),
        from: z.string().trim().optional(),
        to: z.string().trim().optional(),
      })
      .parse(req.query);

    const attendances = await prisma.attendance.findMany({
      where: {
        employeeId: query.employeeId || undefined,
        date: {
          gte: query.from ? parseDateOnly(query.from.slice(0, 10)) : undefined,
          lte: query.to ? parseDateOnly(query.to.slice(0, 10)) : undefined,
        },
      },
      orderBy: [{ date: 'desc' }, { employeeId: 'asc' }],
      include: { employee: { select: { id: true, code: true, name: true } } },
      take: 1000,
    });
    res.json(attendances);
  }),
);

/** DELETE /api/attendance/:id */
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await prisma.attendance.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  }),
);

export default router;
