import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const isProd = (process.env.NODE_ENV ?? 'development') === 'production';

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd,
  port: Number(process.env.PORT ?? 8888),
  /** 0.0.0.0 makes the API reachable on every local interface (LAN IP included). */
  host: process.env.HOST ?? '0.0.0.0',
  databaseUrl: required('DATABASE_URL', isProd ? undefined : 'mysql://root:root@localhost:3306/ems'),
  jwtSecret: required('JWT_SECRET', isProd ? undefined : 'dev-only-insecure-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  /** Comma separated list of allowed origins. `*` allows every origin. */
  corsOrigins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads'),
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 5 * 1024 * 1024),
  /** Set AUTH_REQUIRED=false to run the API without JWT protection (local demos only). */
  authRequired: (process.env.AUTH_REQUIRED ?? 'true').toLowerCase() !== 'false',
};

export type Env = typeof env;
