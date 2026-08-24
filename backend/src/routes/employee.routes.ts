import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { parseDateOnly } from '../utils/datetime';
import { ApiError, asyncHandler } from '../utils/http';

const router = Router();

const STATUSES = ['ACTIVE', 'INACTIVE'] as const;

const employeeSchema = z.object({
  code: z.string().trim().min(1).max(32).optional(),
  name: z.string().trim().min(1, 'Name is required').max(120),
  role: z.string().trim().max(60).optional().nullable(),
  contactNo: z.string().trim().min(1, 'Contact number is required').max(30),
  joiningDate: z.string().trim().min(1, 'Joining date is required'),
  accountNumber: z.string().trim().max(40).optional().nullable(),
  ifscCode: z.string().trim().max(20).optional().nullable(),
  bankName: z.string().trim().max(120).optional().nullable(),
  hourlyRate: z.coerce.number().min(0, 'Hourly rate cannot be negative').default(0),
  status: z.enum(STATUSES).default('ACTIVE'),
});

const listQuerySchema = z.object({
  search: z.string().trim().optional(),
  status: z.enum(STATUSES).optional(),
});

/** Blank strings coming from HTML inputs should be stored as NULL, not "". */
function nullIfBlank(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Next sequential employee code, e.g. EMP0007. */
async function nextEmployeeCode(): Promise<string> {
  const latest = await prisma.employee.findFirst({
    where: { code: { startsWith: 'EMP' } },
    orderBy: { code: 'desc' },
    select: { code: true },
  });
  const current = latest ? Number.parseInt(latest.code.replace(/\D/g, ''), 10) : 0;
  const next = Number.isFinite(current) ? current + 1 : 1;
  return `EMP${String(next).padStart(4, '0')}`;
}

/** GET /api/employees?search=&status= */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search, status } = listQuerySchema.parse(req.query);

    const where: Prisma.EmployeeWhereInput = {};
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { code: { contains: search, mode: 'insensitive' } },
        { contactNo: { contains: search } },
      ];
    }

    const employees = await prisma.employee.findMany({ where, orderBy: { code: 'asc' } });
    res.json(employees);
  }),
);

/** GET /api/employees/:id */
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const employee = await prisma.employee.findUnique({ where: { id: req.params.id } });
    if (!employee) throw ApiError.notFound('Employee not found');
    res.json(employee);
  }),
);

/** POST /api/employees */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const input = employeeSchema.parse(req.body);
    const employee = await prisma.employee.create({
      data: {
        code: input.code?.toUpperCase() ?? (await nextEmployeeCode()),
        name: input.name,
        role: nullIfBlank(input.role) ?? 'Worker',
        contactNo: input.contactNo,
        joiningDate: parseDateOnly(input.joiningDate.slice(0, 10)),
        accountNumber: nullIfBlank(input.accountNumber),
        ifscCode: nullIfBlank(input.ifscCode)?.toUpperCase() ?? null,
        bankName: nullIfBlank(input.bankName),
        hourlyRate: input.hourlyRate,
        status: input.status,
      },
    });
    res.status(201).json(employee);
  }),
);

/** PUT /api/employees/:id */
router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const input = employeeSchema.partial().parse(req.body);

    const existing = await prisma.employee.findUnique({ where: { id: req.params.id } });
    if (!existing) throw ApiError.notFound('Employee not found');

    const employee = await prisma.employee.update({
      where: { id: existing.id },
      data: {
        code: input.code ? input.code.toUpperCase() : undefined,
        name: input.name,
        role: input.role !== undefined ? (nullIfBlank(input.role) ?? 'Worker') : undefined,
        contactNo: input.contactNo,
        joiningDate: input.joiningDate ? parseDateOnly(input.joiningDate.slice(0, 10)) : undefined,
        accountNumber: input.accountNumber !== undefined ? nullIfBlank(input.accountNumber) : undefined,
        ifscCode: input.ifscCode !== undefined ? (nullIfBlank(input.ifscCode)?.toUpperCase() ?? null) : undefined,
        bankName: input.bankName !== undefined ? nullIfBlank(input.bankName) : undefined,
        hourlyRate: input.hourlyRate,
        status: input.status,
      },
    });
    res.json(employee);
  }),
);

/**
 * DELETE /api/employees/:id
 * Payroll history is protected: an employee with attendance, advances or salary
 * records can only be removed with ?force=true, otherwise deactivate instead.
 */
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    const employee = await prisma.employee.findUnique({ where: { id } });
    if (!employee) throw ApiError.notFound('Employee not found');

    const force = String(req.query.force ?? '').toLowerCase() === 'true';
    if (!force) {
      const [attendance, advances, salaries] = await Promise.all([
        prisma.attendance.count({ where: { employeeId: id } }),
        prisma.advance.count({ where: { employeeId: id } }),
        prisma.salary.count({ where: { employeeId: id } }),
      ]);
      const linked = attendance + advances + salaries;
      if (linked > 0) {
        throw ApiError.conflict(
          `${employee.name} has ${linked} linked record(s). Mark the employee INACTIVE instead, or retry with ?force=true to delete the history as well.`,
          { attendance, advances, salaries },
        );
      }
    }

    await prisma.employee.delete({ where: { id } });
    res.json({ success: true });
  }),
);

export default router;
