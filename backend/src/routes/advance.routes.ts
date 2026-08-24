import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { removeUpload, upload } from '../middleware/upload';
import { monthRange, parseDateOnly } from '../utils/datetime';
import { ApiError, asyncHandler } from '../utils/http';

const router = Router();

const TYPES = ['CASH', 'ONLINE'] as const;

const advanceSchema = z.object({
  code: z.string().trim().max(32).optional(),
  employeeId: z.string().trim().min(1, 'Employee is required'),
  dateTime: z.string().trim().min(1, 'Date is required'),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  note: z.string().trim().max(500).optional().nullable(),
  type: z.enum(TYPES).default('CASH'),
});

const listQuerySchema = z.object({
  search: z.string().trim().optional(),
  employeeId: z.string().trim().optional(),
  type: z.enum(TYPES).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(1970).max(9999).optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
});

/**
 * Accepts both an ISO timestamp and a plain date. A plain date is pinned to UTC
 * midnight so it lands in the same month regardless of server timezone.
 */
function parseDateTime(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return parseDateOnly(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw ApiError.badRequest(`Invalid date "${value}"`);
  return date;
}

/** Next sequential advance code, e.g. ADV0042. */
async function nextAdvanceCode(): Promise<string> {
  const latest = await prisma.advance.findFirst({
    where: { code: { startsWith: 'ADV' } },
    orderBy: { code: 'desc' },
    select: { code: true },
  });
  const current = latest ? Number.parseInt(latest.code.replace(/\D/g, ''), 10) : 0;
  const next = Number.isFinite(current) ? current + 1 : 1;
  return `ADV${String(next).padStart(4, '0')}`;
}

const employeeSelect = { select: { id: true, code: true, name: true, status: true } } as const;

/** GET /api/advances */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);

    const where: Prisma.AdvanceWhereInput = {};
    if (query.employeeId) where.employeeId = query.employeeId;
    if (query.type) where.type = query.type;

    if (query.month && query.year) {
      const { start, end } = monthRange(query.month, query.year);
      where.dateTime = { gte: start, lt: end };
    } else if (query.from || query.to) {
      where.dateTime = {
        gte: query.from ? parseDateTime(query.from) : undefined,
        lte: query.to ? parseDateTime(query.to) : undefined,
      };
    }

    if (query.search) {
      where.OR = [
        { code: { contains: query.search, mode: 'insensitive' } },
        { note: { contains: query.search, mode: 'insensitive' } },
        { employee: { name: { contains: query.search, mode: 'insensitive' } } },
        { employee: { code: { contains: query.search, mode: 'insensitive' } } },
      ];
    }

    const advances = await prisma.advance.findMany({
      where,
      orderBy: { dateTime: 'desc' },
      include: { employee: employeeSelect },
    });
    res.json(advances);
  }),
);

/**
 * GET /api/advances/summary?month=&year=&search=
 * One row per employee with their advance total for the period. Active
 * employees with no advances are included so they can still be topped up.
 * Declared before `/:id` so "summary" is not treated as an id.
 */
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);

    const dateFilter: Prisma.DateTimeFilter | undefined =
      query.month && query.year
        ? (() => {
            const { start, end } = monthRange(query.month!, query.year!);
            return { gte: start, lt: end };
          })()
        : query.from || query.to
          ? {
              gte: query.from ? parseDateTime(query.from) : undefined,
              lte: query.to ? parseDateTime(query.to) : undefined,
            }
          : undefined;

    const employeeWhere: Prisma.EmployeeWhereInput = {
      OR: [{ status: 'ACTIVE' }, { advances: { some: dateFilter ? { dateTime: dateFilter } : {} } }],
    };
    if (query.search) {
      employeeWhere.AND = [
        {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { code: { contains: query.search, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const [employees, grouped] = await Promise.all([
      prisma.employee.findMany({
        where: employeeWhere,
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true, role: true, status: true },
      }),
      prisma.advance.groupBy({
        by: ['employeeId'],
        where: {
          ...(dateFilter ? { dateTime: dateFilter } : {}),
          ...(query.type ? { type: query.type } : {}),
        },
        _sum: { amount: true },
        _count: { _all: true },
        _max: { dateTime: true },
      }),
    ]);

    const byEmployee = new Map(grouped.map((row) => [row.employeeId, row]));

    res.json(
      employees.map((employee) => {
        const stats = byEmployee.get(employee.id);
        return {
          employeeId: employee.id,
          code: employee.code,
          name: employee.name,
          role: employee.role,
          status: employee.status,
          totalAmount: Math.round(((stats?._sum.amount ?? 0) + Number.EPSILON) * 100) / 100,
          count: stats?._count._all ?? 0,
          lastDate: stats?._max.dateTime ?? null,
        };
      }),
    );
  }),
);

/** GET /api/advances/:id */
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const advance = await prisma.advance.findUnique({
      where: { id: req.params.id },
      include: { employee: employeeSelect },
    });
    if (!advance) throw ApiError.notFound('Advance not found');
    res.json(advance);
  }),
);

/** POST /api/advances — JSON or multipart/form-data with an optional `attachment` file. */
router.post(
  '/',
  upload.single('attachment'),
  asyncHandler(async (req, res) => {
    const input = advanceSchema.parse(req.body);

    const employee = await prisma.employee.findUnique({ where: { id: input.employeeId } });
    if (!employee) {
      removeUpload(req.file ? `/uploads/${req.file.filename}` : null);
      throw ApiError.badRequest('Employee not found');
    }

    const advance = await prisma.advance.create({
      data: {
        code: input.code?.toUpperCase() ?? (await nextAdvanceCode()),
        employeeId: input.employeeId,
        dateTime: parseDateTime(input.dateTime),
        amount: input.amount,
        note: input.note?.trim() || null,
        type: input.type,
        attachmentPath: req.file ? `/uploads/${req.file.filename}` : null,
      },
      include: { employee: employeeSelect },
    });
    res.status(201).json(advance);
  }),
);

/** PUT /api/advances/:id */
router.put(
  '/:id',
  upload.single('attachment'),
  asyncHandler(async (req, res) => {
    const input = advanceSchema.partial().parse(req.body);

    const existing = await prisma.advance.findUnique({ where: { id: req.params.id } });
    if (!existing) throw ApiError.notFound('Advance not found');

    const removeAttachment = String(req.body?.removeAttachment ?? '').toLowerCase() === 'true';
    const attachmentPath = req.file
      ? `/uploads/${req.file.filename}`
      : removeAttachment
        ? null
        : undefined;

    const advance = await prisma.advance.update({
      where: { id: existing.id },
      data: {
        code: input.code ? input.code.toUpperCase() : undefined,
        employeeId: input.employeeId,
        dateTime: input.dateTime ? parseDateTime(input.dateTime) : undefined,
        amount: input.amount,
        note: input.note !== undefined ? (input.note?.trim() || null) : undefined,
        type: input.type,
        attachmentPath,
      },
      include: { employee: employeeSelect },
    });

    if (attachmentPath !== undefined) removeUpload(existing.attachmentPath);
    res.json(advance);
  }),
);

/** DELETE /api/advances/:id */
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const existing = await prisma.advance.findUnique({ where: { id: req.params.id } });
    if (!existing) throw ApiError.notFound('Advance not found');

    await prisma.advance.delete({ where: { id: existing.id } });
    removeUpload(existing.attachmentPath);
    res.json({ success: true });
  }),
);

export default router;
