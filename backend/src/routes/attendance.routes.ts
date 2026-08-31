import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin, scopedEmployeeId } from '../middleware/auth';
import {
  computeWorkingHours,
  daysInMonth,
  formatDateOnly,
  monthRange,
  parseDateOnly,
  round2,
} from '../utils/datetime';
import { ApiError, asyncHandler, parseId } from '../utils/http';

const router = Router();

const dateQuerySchema = z.object({ date: z.string().trim().min(1, 'date is required') });

const monthQuerySchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(1970).max(9999),
  employeeId: z.coerce.number().int().positive().optional(),
});

const blankToNull = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    const trimmed = typeof value === 'string' ? value.trim() : value;
    return trimmed ? trimmed : null;
  });

/** Where a punch was captured. DEVICE is the biometric reader or kiosk. */
export const PUNCH_SOURCES = ['DEVICE', 'MOBILE'] as const;

const punchSource = z
  .union([z.enum(PUNCH_SOURCES), z.literal(''), z.null()])
  .optional()
  .transform((value) => (value ? value : null));

const dailyRecordSchema = z.object({
  employeeId: z.coerce.number().int().positive(),
  startTime: blankToNull,
  endTime: blankToNull,
  inSource: punchSource,
  outSource: punchSource,
  lunchHours: z.coerce.number().min(0).max(24).default(0),
});

const saveDailySchema = z.object({
  date: z.string().trim().min(1, 'date is required'),
  records: z.array(dailyRecordSchema).min(1, 'At least one record is required'),
});

/**
 * Employees to show on a given day: everyone active, plus anyone already marked
 * that day. When `onlyEmployeeId` is set the roster is a single person.
 */
async function rosterForDate(date: Date, onlyEmployeeId: number | null) {
  return prisma.employee.findMany({
    where: onlyEmployeeId
      ? { id: onlyEmployeeId }
      : {
          OR: [{ status: 'Y' }, { attendances: { some: { date } } }],
        },
    orderBy: { name: 'asc' },
    select: {
      id: true,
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
          inSource: true,
          outSource: true,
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
      name: employee.name,
      role: employee.role,
      status: employee.status,
      hourlyRate: employee.hourlyRate,
      attendanceId: attendance?.id ?? null,
      startTime: attendance?.startTime ?? '',
      endTime: attendance?.endTime ?? '',
      inSource: attendance?.inSource ?? null,
      outSource: attendance?.outSource ?? null,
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
    const roster = await rosterForDate(day, scopedEmployeeId(req));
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
  requireAdmin,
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

    const toClear: number[] = [];
    const toUpsert: {
      employeeId: number;
      startTime: string;
      endTime: string;
      inSource: string | null;
      outSource: string | null;
      lunchHours: number;
      total: number;
    }[] = [];

    for (const record of records) {
      if (!record.startTime || !record.endTime) {
        toClear.push(record.employeeId);
        continue;
      }
      toUpsert.push({
        employeeId: record.employeeId,
        startTime: record.startTime,
        endTime: record.endTime,
        inSource: record.inSource,
        outSource: record.outSource,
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
            inSource: record.inSource,
            outSource: record.outSource,
            lunchHours: record.lunchHours,
            totalWorkingHours: record.total,
          },
          update: {
            startTime: record.startTime,
            endTime: record.endTime,
            inSource: record.inSource,
            outSource: record.outSource,
            lunchHours: record.lunchHours,
            totalWorkingHours: record.total,
          },
        }),
      ),
    ]);

    const roster = await rosterForDate(day, null);
    res.json({
      date: formatDateOnly(day),
      saved: toUpsert.length,
      cleared: toClear.length,
      records: toDailyRows(roster),
    });
  }),
);

/**
 * GET /api/attendance/monthly?month=MM&year=YYYY&employeeId=
 *
 * A punch log: one entry per employee per day worked, carrying the in and out
 * times, where each punch was captured, and the duration. Days with no
 * attendance simply have no row.
 */
router.get(
  '/monthly',
  asyncHandler(async (req, res) => {
    const { month, year, employeeId } = monthQuerySchema.parse(req.query);
    const { start, end } = monthRange(month, year);
    const ownId = scopedEmployeeId(req);

    const attendances = await prisma.attendance.findMany({
      where: {
        date: { gte: start, lt: end },
        employeeId: ownId ?? employeeId,
      },
      orderBy: [{ date: 'asc' }, { employeeId: 'asc' }],
      select: {
        id: true,
        date: true,
        startTime: true,
        endTime: true,
        inSource: true,
        outSource: true,
        lunchHours: true,
        totalWorkingHours: true,
        employee: { select: { id: true, name: true, role: true, status: true } },
      },
    });

    const entries = attendances.map((row) => ({
      id: row.id,
      date: formatDateOnly(row.date),
      employeeId: row.employee.id,
      name: row.employee.name,
      role: row.employee.role,
      status: row.employee.status,
      startTime: row.startTime,
      endTime: row.endTime,
      inSource: row.inSource,
      outSource: row.outSource,
      lunchHours: row.lunchHours,
      totalWorkingHours: row.totalWorkingHours,
    }));

    const bySource = (source: string) =>
      entries.filter((entry) => entry.inSource === source || entry.outSource === source).length;

    res.json({
      month,
      year,
      daysInMonth: daysInMonth(month, year),
      entries,
      totals: {
        entries: entries.length,
        employees: new Set(entries.map((entry) => entry.employeeId)).size,
        totalHours: round2(entries.reduce((sum, entry) => sum + entry.totalWorkingHours, 0)),
        devicePunches: bySource('DEVICE'),
        mobilePunches: bySource('MOBILE'),
      },
    });
  }),
);

/** GET /api/attendance?employeeId=&from=&to= */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = z
      .object({
        employeeId: z.coerce.number().int().positive().optional(),
        from: z.string().trim().optional(),
        to: z.string().trim().optional(),
      })
      .parse(req.query);

    const ownId = scopedEmployeeId(req);
    const attendances = await prisma.attendance.findMany({
      where: {
        employeeId: ownId ?? query.employeeId,
        date: {
          gte: query.from ? parseDateOnly(query.from.slice(0, 10)) : undefined,
          lte: query.to ? parseDateOnly(query.to.slice(0, 10)) : undefined,
        },
      },
      orderBy: [{ date: 'desc' }, { employeeId: 'asc' }],
      include: { employee: { select: { id: true, name: true } } },
      take: 1000,
    });
    res.json(attendances);
  }),
);

/** DELETE /api/attendance/:id */
router.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    await prisma.attendance.delete({ where: { id: parseId(req.params.id) } });
    res.json({ success: true });
  }),
);

export default router;
