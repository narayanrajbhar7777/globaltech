import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAdmin, ROLES, scopedEmployeeId } from '../middleware/auth';
import { formatDateOnly, parseDateOnly } from '../utils/datetime';
import { ApiError, asyncHandler, parseId } from '../utils/http';

const router = Router();

/** Y = active, N = inactive. Stored as the flag; the UI spells it out. */
const STATUSES = ['Y', 'N'] as const;

/** Suggested roles. Anything else within the length limit is still accepted. */
export const ROLE_OPTIONS = ['Welder', 'Fitter', 'Painter', 'Helper', 'Electrician'] as const;

/**
 * "Electrician" is 11 characters, so the cap is 12 rather than 10 — a 10-char
 * limit would reject one of the standard roles.
 */
const ROLE_MAX = 12;

/** Letters, digits, spaces and the two punctuation marks the business uses. */
const NAME_PATTERN = /^[A-Za-z0-9 :-]+$/;

/** Trims, then treats an empty string as "not provided". */
const optionalText = z
  .string()
  .trim()
  .transform((value) => (value.length ? value : null))
  .nullish();

const dateOnly = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}/, 'Use a valid date')
  .transform((value) => value.slice(0, 10))
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)), 'Use a valid date');

const employeeSchema = z.object({
  // Employees are identified by their primary key; there is no separate
  // business-facing number to accept from the client.
  name: z
    .string()
    .trim()
    .min(1, 'Full name is required')
    .max(30, 'Full name cannot exceed 30 characters')
    .regex(NAME_PATTERN, 'Full name may contain letters, numbers, spaces, "-" and ":" only'),
  role: z
    .string()
    .trim()
    .min(1, 'Role is required')
    .max(ROLE_MAX, `Role cannot exceed ${ROLE_MAX} characters`),
  contactNo: z
    .string()
    .trim()
    .regex(/^\d{10}$/, 'Contact number must be exactly 10 digits'),
  joiningDate: dateOnly,
  dateOfBirth: dateOnly,
  accountNumber: optionalText.refine(
    (value) => value === null || value === undefined || /^\d{1,20}$/.test(value),
    'Account number must be digits only, up to 20',
  ),
  ifscCode: optionalText.refine(
    (value) => value === null || value === undefined || /^[A-Za-z0-9]{1,20}$/.test(value),
    'IFSC code must be letters and digits only, up to 20 characters',
  ),
  bankName: optionalText.refine(
    (value) => value === null || value === undefined || value.length <= 30,
    'Bank name cannot exceed 30 characters',
  ),
  hourlyRate: z.coerce
    .number()
    .min(0, 'Hourly rate cannot be negative')
    .max(100000, 'Hourly rate is unrealistically high')
    // 125.37 is fine; 125.375 is not — money stops at paise.
    .refine((value) => Math.round(value * 100) === value * 100, 'Hourly rate allows at most 2 decimals'),
  status: z.enum(STATUSES),
});

const listQuerySchema = z.object({
  search: z.string().trim().optional(),
  status: z.enum(STATUSES).optional(),
});

/**
 * Cross-field checks that only make sense once every field has parsed.
 * A date of birth after the joining date, or in the future, is a typo.
 */
function assertDatesAreSane(joiningDate?: string | null, dateOfBirth?: string | null): void {
  if (!dateOfBirth) return;
  const born = Date.parse(`${dateOfBirth}T00:00:00.000Z`);
  if (born > Date.now()) throw ApiError.badRequest('Date of birth cannot be in the future');
  if (joiningDate && born > Date.parse(`${joiningDate}T00:00:00.000Z`)) {
    throw ApiError.badRequest('Date of birth must be before the joining date');
  }
}

/** GET /api/employees?search=&status= */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search, status } = listQuerySchema.parse(req.query);

    const where: Prisma.EmployeeWhereInput = {};
    // An employee account only ever sees its own record.
    const ownId = scopedEmployeeId(req);
    if (ownId) where.id = ownId;
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { contactNo: { contains: search } },
        { role: { contains: search, mode: 'insensitive' } },
      ];
    }

    const employees = await prisma.employee.findMany({ where, orderBy: { name: 'asc' } });
    res.json(employees);
  }),
);

/** GET /api/employees/:id */
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const ownId = scopedEmployeeId(req);
    if (ownId && ownId !== id) throw ApiError.forbidden('You can only view your own record');

    const employee = await prisma.employee.findUnique({
      where: { id },
      include: { user: { select: { id: true, username: true, role: true } } },
    });
    if (!employee) throw ApiError.notFound('Employee not found');
    res.json(employee);
  }),
);

/** POST /api/employees */
router.post(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = employeeSchema.parse(req.body);
    assertDatesAreSane(input.joiningDate, input.dateOfBirth);

    const employee = await prisma.employee.create({
      data: {
        name: input.name,
        role: input.role,
        contactNo: input.contactNo,
        joiningDate: parseDateOnly(input.joiningDate),
        dateOfBirth: parseDateOnly(input.dateOfBirth),
        accountNumber: input.accountNumber ?? null,
        ifscCode: input.ifscCode?.toUpperCase() ?? null,
        bankName: input.bankName ?? null,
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
  requireAdmin,
  asyncHandler(async (req, res) => {
    const input = employeeSchema.partial().parse(req.body);

    const existing = await prisma.employee.findUnique({ where: { id: parseId(req.params.id) } });
    if (!existing) throw ApiError.notFound('Employee not found');

    // Compare against whichever date is not being changed in this request.
    assertDatesAreSane(
      input.joiningDate ?? formatDateOnly(existing.joiningDate),
      input.dateOfBirth,
    );

    const employee = await prisma.employee.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        role: input.role,
        contactNo: input.contactNo,
        joiningDate: input.joiningDate ? parseDateOnly(input.joiningDate) : undefined,
        dateOfBirth: input.dateOfBirth ? parseDateOnly(input.dateOfBirth) : undefined,
        accountNumber: input.accountNumber !== undefined ? (input.accountNumber ?? null) : undefined,
        ifscCode:
          input.ifscCode !== undefined ? (input.ifscCode?.toUpperCase() ?? null) : undefined,
        bankName: input.bankName !== undefined ? (input.bankName ?? null) : undefined,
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
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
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

const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use letters, numbers, dot, dash or underscore only'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

/**
 * PUT /api/employees/:id/login
 * Creates or updates the employee's own login. An EMPLOYEE account can read
 * only its linked record's attendance, advances and salary.
 */
router.put(
  '/:id/login',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const { username, password } = loginSchema.parse(req.body);

    const employee = await prisma.employee.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!employee) throw ApiError.notFound('Employee not found');

    // Guard against stealing a username already used by another account.
    const clash = await prisma.user.findUnique({ where: { username } });
    if (clash && clash.employeeId !== id) {
      throw ApiError.conflict(`Username "${username}" is already taken`);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = employee.user
      ? await prisma.user.update({
          where: { id: employee.user.id },
          data: { username, passwordHash, name: employee.name, role: ROLES.EMPLOYEE },
        })
      : await prisma.user.create({
          data: {
            username,
            passwordHash,
            name: employee.name,
            role: ROLES.EMPLOYEE,
            employeeId: id,
          },
        });

    res.json({ id: user.id, username: user.username, role: user.role, employeeId: user.employeeId });
  }),
);

/** DELETE /api/employees/:id/login — revokes the employee's access. */
router.delete(
  '/:id/login',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const user = await prisma.user.findUnique({ where: { employeeId: id } });
    if (!user) throw ApiError.notFound('This employee has no login');

    await prisma.user.delete({ where: { id: user.id } });
    res.json({ success: true });
  }),
);

export default router;
