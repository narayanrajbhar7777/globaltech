import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ApiError } from '../utils/http';

export const ROLES = { ADMIN: 'ADMIN', EMPLOYEE: 'EMPLOYEE' } as const;

export interface AuthPayload {
  /** User id — an integer primary key. */
  sub: number;
  username: string;
  name: string;
  /** ADMIN or EMPLOYEE. */
  role: string;
  /** Staff record an EMPLOYEE account may read; null for admins. */
  employeeId: number | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn } as jwt.SignOptions);
}

export function verifyToken(token: string): AuthPayload {
  try {
    // jwt types `sub` as a string; ours is the integer user id, so go via unknown.
    return jwt.verify(token, env.jwtSecret) as unknown as AuthPayload;
  } catch {
    throw ApiError.unauthorized('Invalid or expired session, please sign in again');
  }
}

/** Rejects the request unless the caller is an administrator. */
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!env.authRequired) {
    next();
    return;
  }
  if (req.user?.role !== ROLES.ADMIN) {
    next(ApiError.forbidden('Administrator access required'));
    return;
  }
  next();
};

/**
 * The employee a request is limited to, or null when the caller may see
 * everyone. Every read route funnels through this so an employee account can
 * never widen its own scope by passing a different id in the query string.
 */
export function scopedEmployeeId(req: { user?: AuthPayload }): number | null {
  const user = req.user;
  if (!user || user.role === ROLES.ADMIN) return null;
  if (!user.employeeId) {
    throw ApiError.forbidden('This account is not linked to an employee record');
  }
  return user.employeeId;
}

/** Rejects the request unless a valid bearer token is present. */
export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!env.authRequired) {
    next();
    return;
  }
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    next(ApiError.unauthorized('Missing bearer token'));
    return;
  }
  try {
    req.user = verifyToken(token);
    next();
  } catch (error) {
    next(error);
  }
};
