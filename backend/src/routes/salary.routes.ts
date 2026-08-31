import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin, scopedEmployeeId } from '../middleware/auth';
import { monthRange, round2 } from '../utils/datetime';
import { ApiError, asyncHandler, parseId } from '../utils/http';

const router = Router();

const STATUSES = ['GENERATED', 'PAID'] as const;

const monthQuerySchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(1970).max(9999),
});

const generateSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(1970).max(9999),
  /** Omit to generate for every employee that worked in the month. */
  items: z
    .array(
      z.object({
        employeeId: z.coerce.number().int().positive(),
        deductAdvance: z.boolean().default(true),
        rate: z.coerce.number().min(0).optional(),
      }),
    )
    .optional(),
  /** Regenerate rows that are already marked PAID. */
  overwritePaid: z.boolean().default(false),
});

const statusSchema = z.object({ status: z.enum(STATUSES) });

interface SummaryRow {
  employeeId: number;
  name: string;
  role: string | null;
  status: string;
  rate: number;
  workingHours: number;
  daysPresent: number;
  grossAmount: number;
  advanceAmount: number;
  netAmount: number;
  salaryId: number | null;
  salaryStatus: string | null;
  deductAdvance: boolean;
  generated: boolean;
}

/**
 * Recomputes the month from source data (attendance + advances) for every
 * employee, merging in any salary row that was already generated.
 */
async function buildSummary(
  month: number,
  year: number,
  onlyEmployeeId: number | null = null,
): Promise<SummaryRow[]> {
  const { start, end } = monthRange(month, year);
  const scope = onlyEmployeeId ? { employeeId: onlyEmployeeId } : {};

  const [employees, attendances, advanceTotals, salaries] = await Promise.all([
    prisma.employee.findMany({
      where: onlyEmployeeId
        ? { id: onlyEmployeeId }
        : {
            OR: [
              { status: 'Y' },
              { attendances: { some: { date: { gte: start, lt: end } } } },
              { salaries: { some: { month, year } } },
            ],
          },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, role: true, status: true, hourlyRate: true },
    }),
    prisma.attendance.findMany({
      where: { date: { gte: start, lt: end }, ...scope },
      select: { employeeId: true, totalWorkingHours: true },
    }),
    prisma.advance.groupBy({
      by: ['employeeId'],
      where: { dateTime: { gte: start, lt: end }, ...scope },
      _sum: { amount: true },
    }),
    prisma.salary.findMany({ where: { month, year, ...scope } }),
  ]);

  const hoursByEmployee = new Map<number, { hours: number; days: number }>();
  for (const attendance of attendances) {
    const entry = hoursByEmployee.get(attendance.employeeId) ?? { hours: 0, days: 0 };
    entry.hours += attendance.totalWorkingHours;
    if (attendance.totalWorkingHours > 0) entry.days += 1;
    hoursByEmployee.set(attendance.employeeId, entry);
  }

  const advanceByEmployee = new Map(
    advanceTotals.map((row) => [row.employeeId, round2(row._sum.amount ?? 0)]),
  );
  const salaryByEmployee = new Map(salaries.map((salary) => [salary.employeeId, salary]));

  return employees.map((employee) => {
    const worked = hoursByEmployee.get(employee.id) ?? { hours: 0, days: 0 };
    const workingHours = round2(worked.hours);
    const advanceAmount = advanceByEmployee.get(employee.id) ?? 0;
    const salary = salaryByEmployee.get(employee.id);

    const rate = salary?.rate ?? employee.hourlyRate;
    const grossAmount = round2(workingHours * rate);
    // A generated row remembers whether advances were deducted at generation time.
    const deductAdvance = salary ? salary.advanceAmount > 0 || advanceAmount === 0 : true;
    const netAmount = salary
      ? salary.netAmount
      : round2(grossAmount - (deductAdvance ? advanceAmount : 0));

    return {
      employeeId: employee.id,
      name: employee.name,
      role: employee.role,
      status: employee.status,
      rate,
      workingHours: salary ? salary.workingHours : workingHours,
      daysPresent: worked.days,
      grossAmount: salary ? salary.grossAmount : grossAmount,
      advanceAmount: salary ? salary.advanceAmount : advanceAmount,
      netAmount,
      salaryId: salary?.id ?? null,
      salaryStatus: salary?.status ?? null,
      deductAdvance,
      generated: Boolean(salary),
    };
  });
}

function totalsOf(rows: SummaryRow[]) {
  return {
    employees: rows.length,
    workingHours: round2(rows.reduce((sum, row) => sum + row.workingHours, 0)),
    grossAmount: round2(rows.reduce((sum, row) => sum + row.grossAmount, 0)),
    advanceAmount: round2(rows.reduce((sum, row) => sum + row.advanceAmount, 0)),
    netAmount: round2(rows.reduce((sum, row) => sum + row.netAmount, 0)),
  };
}

/** GET /api/salary/summary?month=MM&year=YYYY */
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const { month, year } = monthQuerySchema.parse(req.query);
    const rows = await buildSummary(month, year, scopedEmployeeId(req));
    res.json({ month, year, rows, totals: totalsOf(rows) });
  }),
);

/** GET /api/salary?month=MM&year=YYYY — saved salary records only. */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = z
      .object({
        month: z.coerce.number().int().min(1).max(12).optional(),
        year: z.coerce.number().int().min(1970).max(9999).optional(),
        status: z.enum(STATUSES).optional(),
        employeeId: z.coerce.number().int().positive().optional(),
      })
      .parse(req.query);

    const ownId = scopedEmployeeId(req);
    const salaries = await prisma.salary.findMany({
      where: {
        month: query.month,
        year: query.year,
        status: query.status,
        employeeId: ownId ?? query.employeeId,
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }, { employee: { name: 'asc' } }],
      include: { employee: { select: { id: true, name: true, status: true } } },
    });
    res.json(salaries);
  }),
);

/**
 * POST /api/salary/generate
 * Amounts are always recomputed server side; the client only decides which
 * employees to generate and whether their advances are deducted.
 */
router.post(
  '/generate',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { month, year, items, overwritePaid } = generateSchema.parse(req.body);

    const summary = await buildSummary(month, year);
    const summaryById = new Map(summary.map((row) => [row.employeeId, row]));

    const requested =
      items ?? summary.filter((row) => row.workingHours > 0).map((row) => ({
        employeeId: row.employeeId,
        deductAdvance: true,
        rate: undefined as number | undefined,
      }));

    if (requested.length === 0) {
      throw ApiError.badRequest('Nothing to generate — no attendance recorded for this month');
    }

    const unknown = requested.filter((item) => !summaryById.has(item.employeeId));
    if (unknown.length) {
      throw ApiError.badRequest('Unknown employee id(s) in payload', {
        unknown: unknown.map((item) => item.employeeId),
      });
    }

    const skipped: { employeeId: number; name: string; reason: string }[] = [];
    const writes: {
      employeeId: number;
      rate: number;
      workingHours: number;
      grossAmount: number;
      advanceAmount: number;
      netAmount: number;
    }[] = [];

    for (const item of requested) {
      const row = summaryById.get(item.employeeId)!;
      if (row.salaryStatus === 'PAID' && !overwritePaid) {
        skipped.push({ employeeId: row.employeeId, name: row.name, reason: 'Already marked PAID' });
        continue;
      }

      // Re-derive from raw hours so a previously generated row cannot skew the maths.
      const rate = item.rate ?? row.rate;
      const workingHours = row.workingHours;
      const grossAmount = round2(workingHours * rate);
      const advanceAmount = item.deductAdvance ? row.advanceAmount : 0;

      writes.push({
        employeeId: row.employeeId,
        rate,
        workingHours,
        grossAmount,
        advanceAmount,
        netAmount: round2(grossAmount - advanceAmount),
      });
    }

    if (writes.length) {
      await prisma.$transaction(
        writes.map((write) =>
          prisma.salary.upsert({
            where: {
              employeeId_month_year: { employeeId: write.employeeId, month, year },
            },
            create: { ...write, month, year, status: 'GENERATED' },
            update: { ...write, status: 'GENERATED' },
          }),
        ),
      );
    }

    const rows = await buildSummary(month, year);
    res.json({
      month,
      year,
      generated: writes.length,
      skipped,
      rows,
      totals: totalsOf(rows),
    });
  }),
);

/** PUT /api/salary/:id/status */
router.put(
  '/:id/status',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { status } = statusSchema.parse(req.body);
    const salary = await prisma.salary.update({
      where: { id: parseId(req.params.id) },
      data: { status },
      include: { employee: { select: { id: true, name: true } } },
    });
    res.json(salary);
  }),
);

/** DELETE /api/salary/:id — paid rows require ?force=true. */
router.delete(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const salary = await prisma.salary.findUnique({ where: { id: parseId(req.params.id) } });
    if (!salary) throw ApiError.notFound('Salary record not found');

    const force = String(req.query.force ?? '').toLowerCase() === 'true';
    if (salary.status === 'PAID' && !force) {
      throw ApiError.conflict('This salary is marked PAID. Retry with ?force=true to delete it.');
    }

    await prisma.salary.delete({ where: { id: salary.id } });
    res.json({ success: true });
  }),
);

export default router;
