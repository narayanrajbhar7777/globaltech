import type { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin } from '../middleware/auth';
import { removeUpload } from '../middleware/upload';
import { formatDateOnly, parseDateOnly } from '../utils/datetime';
import { ApiError, asyncHandler } from '../utils/http';

/**
 * Bulk data maintenance — the destructive half of the admin surface.
 *
 * These live apart from the CRUD routers on purpose: every handler here can
 * erase thousands of rows in one call, so they share a single confirmation
 * gate rather than repeating one per resource file.
 */
const router = Router();

/** Every route below wipes data; none of it is readable to a non-admin. */
router.use(requireAdmin);

const RESOURCES = {
  employees: { noun: 'EMPLOYEES', ranged: false },
  attendance: { noun: 'ATTENDANCE', ranged: true },
  advances: { noun: 'ADVANCES', ranged: true },
  salaries: { noun: 'SALARIES', ranged: true },
} as const;

type ResourceKey = keyof typeof RESOURCES;

/**
 * The phrase an admin must type back. A full wipe and a ranged delete have
 * different phrases so a confirmation typed for one can never authorise the
 * other — "DELETE ATTENDANCE" will not clear the whole table.
 */
export function confirmPhrase(resource: ResourceKey, everything: boolean): string {
  const { noun } = RESOURCES[resource];
  return everything ? `DELETE ALL ${noun}` : `DELETE ${noun}`;
}

function parseResource(value: string | undefined): ResourceKey {
  if (value && value in RESOURCES) return value as ResourceKey;
  throw ApiError.notFound(`Unknown resource "${value ?? ''}"`);
}

const rangeSchema = z.object({
  from: z.string().trim().min(1).optional(),
  to: z.string().trim().min(1).optional(),
});

interface Range {
  from: Date | null;
  to: Date | null;
  /** True when neither bound was supplied — the whole table is in scope. */
  everything: boolean;
}

function parseRange(resource: ResourceKey, query: unknown): Range {
  const { from, to } = rangeSchema.parse(query);

  if (!RESOURCES[resource].ranged && (from || to)) {
    throw ApiError.badRequest(`${resource} cannot be deleted by date range`);
  }

  const start = from ? parseDateOnly(from.slice(0, 10)) : null;
  const end = to ? parseDateOnly(to.slice(0, 10)) : null;
  if (start && end && start > end) {
    throw ApiError.badRequest('"from" must be on or before "to"');
  }

  return { from: start, to: end, everything: !start && !end };
}

/** One day past `date` — the exclusive upper bound for a timestamp column. */
function dayAfter(date: Date): Date {
  return new Date(date.getTime() + 24 * 60 * 60 * 1000);
}

function attendanceWhere({ from, to }: Range): Prisma.AttendanceWhereInput {
  if (!from && !to) return {};
  return { date: { gte: from ?? undefined, lte: to ?? undefined } };
}

function advanceWhere({ from, to }: Range): Prisma.AdvanceWhereInput {
  if (!from && !to) return {};
  // dateTime carries a clock time, so the upper bound covers the whole day.
  return { dateTime: { gte: from ?? undefined, lt: to ? dayAfter(to) : undefined } };
}

/**
 * Salary is filed by month and year, not by date, so a range selects whole
 * months: any payslip from the month containing `from` through the month
 * containing `to`.
 */
function salaryWhere({ from, to }: Range): Prisma.SalaryWhereInput {
  const clauses: Prisma.SalaryWhereInput[] = [];

  if (from) {
    const year = from.getUTCFullYear();
    const month = from.getUTCMonth() + 1;
    clauses.push({ OR: [{ year: { gt: year } }, { year, month: { gte: month } }] });
  }
  if (to) {
    const year = to.getUTCFullYear();
    const month = to.getUTCMonth() + 1;
    clauses.push({ OR: [{ year: { lt: year } }, { year, month: { lte: month } }] });
  }

  return clauses.length ? { AND: clauses } : {};
}

/** How many rows the given scope covers, without touching anything. */
async function countFor(resource: ResourceKey, range: Range): Promise<number> {
  switch (resource) {
    case 'employees':
      return prisma.employee.count();
    case 'attendance':
      return prisma.attendance.count({ where: attendanceWhere(range) });
    case 'advances':
      return prisma.advance.count({ where: advanceWhere(range) });
    case 'salaries':
      return prisma.salary.count({ where: salaryWhere(range) });
  }
}

/**
 * Deleting employees cascades through every child table, so the caller is told
 * what else goes with them before confirming.
 */
async function employeeCascade() {
  const [attendance, advances, salaries, logins] = await Promise.all([
    prisma.attendance.count(),
    prisma.advance.count(),
    prisma.salary.count(),
    prisma.user.count({ where: { employeeId: { not: null } } }),
  ]);
  return { attendance, advances, salaries, logins };
}

/** GET /api/maintenance/stats — what exists right now, per resource. */
router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const [
      employees,
      activeEmployees,
      attendance,
      attendanceSpan,
      advances,
      advanceSpan,
      salaries,
      salarySpan,
    ] = await Promise.all([
      prisma.employee.count(),
      prisma.employee.count({ where: { status: 'Y' } }),
      prisma.attendance.count(),
      prisma.attendance.aggregate({ _min: { date: true }, _max: { date: true } }),
      prisma.advance.count(),
      prisma.advance.aggregate({ _min: { dateTime: true }, _max: { dateTime: true } }),
      prisma.salary.count(),
      prisma.salary.findMany({
        distinct: ['year'],
        orderBy: { year: 'asc' },
        select: { year: true },
      }),
    ]);

    res.json({
      employees: {
        total: employees,
        active: activeEmployees,
        inactive: employees - activeEmployees,
      },
      attendance: {
        total: attendance,
        earliest: attendanceSpan._min.date ? formatDateOnly(attendanceSpan._min.date) : null,
        latest: attendanceSpan._max.date ? formatDateOnly(attendanceSpan._max.date) : null,
      },
      advances: {
        total: advances,
        earliest: advanceSpan._min.dateTime ? formatDateOnly(advanceSpan._min.dateTime) : null,
        latest: advanceSpan._max.dateTime ? formatDateOnly(advanceSpan._max.dateTime) : null,
      },
      salaries: {
        total: salaries,
        earliestYear: salarySpan.at(0)?.year ?? null,
        latestYear: salarySpan.at(-1)?.year ?? null,
      },
    });
  }),
);

/**
 * GET /api/maintenance/:resource/preview?from=&to=
 * The exact number a delete with these parameters would remove.
 */
router.get(
  '/:resource/preview',
  asyncHandler(async (req, res) => {
    const resource = parseResource(req.params.resource);
    const range = parseRange(resource, req.query);
    const count = await countFor(resource, range);

    res.json({
      resource,
      count,
      scope: range.everything ? 'all' : 'range',
      from: range.from ? formatDateOnly(range.from) : null,
      to: range.to ? formatDateOnly(range.to) : null,
      confirmPhrase: confirmPhrase(resource, range.everything),
      ...(resource === 'employees' ? { cascade: await employeeCascade() } : {}),
    });
  }),
);

/**
 * DELETE /api/maintenance/:resource?confirm=&from=&to=
 *
 * Omitting both bounds targets the entire table and demands the stronger
 * "DELETE ALL …" phrase. Employees cascade to their attendance, advances,
 * salary and login; admin logins are not linked to an employee and survive.
 */
router.delete(
  '/:resource',
  asyncHandler(async (req, res) => {
    const resource = parseResource(req.params.resource);
    const { confirm } = z.object({ confirm: z.string().optional() }).parse(req.query);
    const range = parseRange(resource, req.query);

    const expected = confirmPhrase(resource, range.everything);
    if (confirm !== expected) {
      throw ApiError.badRequest(`Type "${expected}" exactly to confirm this`);
    }

    let deleted = 0;
    let cascade: Awaited<ReturnType<typeof employeeCascade>> | undefined;

    switch (resource) {
      case 'employees': {
        cascade = await employeeCascade();
        // Grab attachment paths first — the rows are gone after the cascade.
        const attachments = await prisma.advance.findMany({
          where: { attachmentPath: { not: null } },
          select: { attachmentPath: true },
        });
        ({ count: deleted } = await prisma.employee.deleteMany({}));
        for (const row of attachments) removeUpload(row.attachmentPath);
        break;
      }
      case 'attendance': {
        ({ count: deleted } = await prisma.attendance.deleteMany({
          where: attendanceWhere(range),
        }));
        break;
      }
      case 'advances': {
        const where = advanceWhere(range);
        const attachments = await prisma.advance.findMany({
          where: { ...where, attachmentPath: { not: null } },
          select: { attachmentPath: true },
        });
        ({ count: deleted } = await prisma.advance.deleteMany({ where }));
        // Only unlink once the rows are actually gone.
        for (const row of attachments) removeUpload(row.attachmentPath);
        break;
      }
      case 'salaries': {
        ({ count: deleted } = await prisma.salary.deleteMany({ where: salaryWhere(range) }));
        break;
      }
    }

    res.json({
      success: true,
      resource,
      deleted,
      scope: range.everything ? 'all' : 'range',
      from: range.from ? formatDateOnly(range.from) : null,
      to: range.to ? formatDateOnly(range.to) : null,
      ...(cascade ? { cascade } : {}),
    });
  }),
);

export default router;
