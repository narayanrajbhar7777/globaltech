import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Application level error carrying an HTTP status code. */
export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }

  static badRequest(message = 'Bad request', details?: unknown) {
    return new ApiError(400, message, details);
  }
  static unauthorized(message = 'Unauthorized') {
    return new ApiError(401, message);
  }
  static forbidden(message = 'Forbidden') {
    return new ApiError(403, message);
  }
  static notFound(message = 'Not found') {
    return new ApiError(404, message);
  }
  static conflict(message = 'Conflict', details?: unknown) {
    return new ApiError(409, message, details);
  }
}

/**
 * Route params arrive as strings; every id in this schema is an integer.
 * Rejects anything non-numeric with a 400 rather than letting Prisma throw.
 */
export function parseId(value: string | undefined, label = 'id'): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw ApiError.badRequest(`Invalid ${label} "${value ?? ''}" — expected a positive integer`);
  }
  return id;
}

/** Wraps an async handler so rejected promises reach the error middleware. */
export function asyncHandler(handler: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
