import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { requireAuth, signToken } from '../middleware/auth';
import { ApiError, asyncHandler } from '../utils/http';

const router = Router();

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6, 'New password must be at least 6 characters'),
});

/** POST /api/auth/login */
router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user) throw ApiError.unauthorized('Invalid username or password');

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) throw ApiError.unauthorized('Invalid username or password');

    const payload = {
      sub: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      employeeId: user.employeeId,
    };
    res.json({
      token: signToken(payload),
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        employeeId: user.employeeId,
      },
    });
  }),
);

/** GET /api/auth/me */
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) {
      res.json({ user: null });
      return;
    }
    const user = await prisma.user.findUnique({
      where: { id: req.user.sub },
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        employeeId: true,
        createdAt: true,
        employee: { select: { id: true, name: true, status: true } },
      },
    });
    if (!user) throw ApiError.unauthorized('Account no longer exists');
    res.json({ user });
  }),
);

/** POST /api/auth/change-password */
router.post(
  '/change-password',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw ApiError.unauthorized();
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);

    const user = await prisma.user.findUnique({ where: { id: req.user.sub } });
    if (!user) throw ApiError.unauthorized('Account no longer exists');

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) throw ApiError.badRequest('Current password is incorrect');

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 10) },
    });
    res.json({ success: true });
  }),
);

export default router;
