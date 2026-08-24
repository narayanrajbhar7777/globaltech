# Employee Management & Payroll System

A production-ready, decoupled payroll application: employees, daily/monthly attendance,
cash & online advances, and monthly salary generation.

| Layer | Stack |
|---|---|
| Frontend | React 18 + TypeScript, Vite, Tailwind CSS, shadcn-style UI (Radix), React Router |
| Backend | Node.js + Express 4 + TypeScript, Prisma ORM, Zod validation, JWT auth |
| Database | PostgreSQL |

```
E:\ET
├── backend/          Express REST API + Prisma schema, migrations and seed
├── frontend/         Vite React app
└── render.yaml       Render blueprint (API + free PostgreSQL)
```

---

## 1. Quick start (local)

Prerequisites: **Node.js 18.18+** and a reachable **PostgreSQL** instance.

### Backend

```bash
cd backend
cp .env.example .env          # then edit DATABASE_URL and JWT_SECRET
npm install                   # also runs `prisma generate`
npm run prisma:migrate        # creates the tables
npm run seed                  # admin account + demo data
npm run dev                   # http://localhost:8888
```

### Frontend

```bash
cd frontend
npm install
npm run dev                   # http://localhost:7777
```

The dev server proxies `/api` and `/uploads` to the backend, so no `VITE_API_URL`
is needed locally and there are no CORS issues.

**Default login:** `admin` / `admin123` — change it from the account menu (or set
`SEED_ADMIN_PASSWORD` before seeding).

### Running on a LAN IP

Both servers bind to every interface, so the app is reachable from other devices:

- Frontend — `http://<your-ip>:7777` (Vite `host: true`)
- Backend — `http://<your-ip>:8888` (`HOST=0.0.0.0`)

Windows Firewall may need inbound rules for ports 7777/8888 before *other*
machines can connect. The frontend always calls the backend through its own
origin (`/api`), so the app keeps working even when the machine's IP changes.

---

## 2. Environment variables

### `backend/.env`

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. URL-encode specials in the password (`@` → `%40`). |
| `PORT` | API port (default `8888`). Render injects its own. |
| `HOST` | Bind address, default `0.0.0.0`. Use `127.0.0.1` to restrict to localhost. |
| `JWT_SECRET` | Long random string. **Required in production.** |
| `JWT_EXPIRES_IN` | Token lifetime, default `7d`. |
| `AUTH_REQUIRED` | `false` disables JWT protection — local demos only. |
| `CORS_ORIGIN` | Comma-separated allowed origins, or `*`. Set to the real frontend origin in production. |
| `UPLOAD_DIR` / `MAX_UPLOAD_BYTES` | Advance attachment storage and size cap (default 5 MB). |
| `SEED_ADMIN_*`, `SEED_DEMO` | Seed behaviour. `SEED_DEMO=false` seeds only the admin. |

Using a schema other than `public` keeps the app's tables isolated:

```
DATABASE_URL="postgresql://user:pass@host:5432/dbname?schema=ems"
```

Managed providers usually need SSL: append `&sslmode=require`.

### `frontend/.env`

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Backend base URL **without** `/api`. Leave unset in dev. |
| `VITE_PROXY_TARGET` | Override the dev proxy target (default `http://127.0.0.1:8888`). |

---

## 3. Data model (Prisma)

| Model | Notes |
|---|---|
| `User` | Admin accounts. `username` unique, bcrypt `passwordHash`. |
| `Employee` | `code` unique, hourly rate, status `ACTIVE`/`INACTIVE`, bank details. Indexed on `status` and `name`. |
| `Attendance` | Unique on `[employeeId, date]`, indexed on `date`. `totalWorkingHours` = (end − start) − lunch. |
| `Advance` | `code` unique, `CASH`/`ONLINE`, optional attachment. Indexed on `employeeId` and `dateTime`. |
| `Salary` | Unique on `[employeeId, month, year]`, indexed on `[month, year]`. Status `GENERATED`/`PAID`. |

Dates are stored at **UTC midnight** so the unique attendance constraint is
stable regardless of server timezone.

### Hours and pay

```
total working hr  = end − start            (an end before start = overnight shift)
actual working hr = total − lunch          (never negative)
gross             = actual hours × hourly rate
net               = gross − advances taken that month (when deduction is enabled)
```

Attendance rows store the *actual* (payable) hours. Turning off "deduct lunch"
for an employee records a lunch of `0` for that day.

---

## 4. API reference

All routes are under `/api`. Everything except `/api/auth/login` requires
`Authorization: Bearer <token>`.

**Auth**
- `POST /auth/login` → `{ token, user }`
- `GET /auth/me`
- `POST /auth/change-password`

**Employees**
- `GET /employees?search=&status=` — search matches name, code and contact
- `GET /employees/:id`
- `POST /employees` — `code` is auto-numbered (`EMP0001`) when omitted
- `PUT /employees/:id`
- `DELETE /employees/:id` — refuses (409) when history exists; `?force=true` cascades

**Attendance**
- `GET /attendance/daily?date=YYYY-MM-DD` — roster with any saved hours
- `POST /attendance/daily` — upserts the listed employees only; a row with a blank
  start or end **clears** that employee's day. Employees left out of the payload
  are never touched.
- `GET /attendance/monthly?month=MM&year=YYYY` — per-day grid, totals, days present
- `GET /attendance?employeeId=&from=&to=` · `DELETE /attendance/:id`

**Advances**
- `GET /advances?search=&employeeId=&type=&month=&year=&from=&to=`
- `GET /advances/summary?...` — one row per employee with their total, count and last date
- `GET /advances/:id`
- `POST /advances` · `PUT /advances/:id` — JSON, or `multipart/form-data` with an
  `attachment` file (image/PDF)
- `DELETE /advances/:id` — also removes the stored attachment

**Salary**
- `GET /salary/summary?month=MM&year=YYYY` — recomputed from attendance + advances,
  merged with any generated rows
- `GET /salary?month=&year=&status=&employeeId=`
- `POST /salary/generate` — `{ month, year, items: [{ employeeId, deductAdvance }] }`.
  Amounts are always recalculated server-side; `PAID` rows are skipped unless
  `overwritePaid: true`.
- `PUT /salary/:id/status` — `{ status: "PAID" | "GENERATED" }`
- `DELETE /salary/:id` — paid rows need `?force=true`

**Dashboard**
- `GET /dashboard/summary?month=&year=` — headcount, hours, advances, payroll totals
  and a 6-month net-payroll trend

Errors are always `{ error, details? }` with a matching HTTP status.

---

## 5. Application pages

| Page | What it does |
|---|---|
| **Dashboard** | Active headcount, salary paid/pending, advances, hours logged, present today, 6-month net payroll trend, recent advances. |
| **Employees** | Searchable table (debounced server query + `useTransition` client filter), add/edit dialog covering basic and bank details, protected delete. |
| **Attendance › Daily** | Pick a date, search the roster, tick the employees to record. A bulk-entry bar fills start/end/lunch across every selected row at once. Columns: select, code, name, start, end, deduct-lunch toggle, lunch hr, total working hr, actual working hr. Only ticked employees are written on save. |
| **Attendance › Monthly** | Days 1–31 as columns with sticky employee and total columns, days present and monthly totals. |
| **Advances** | One row per employee — code, name, total amount, last advance — with *Add amount* and *Report* actions. |
| **Advances › Report** | Every entry for one employee (amount, type, date & time, note, attachment) with add, edit and delete. New entries default to the current date and time. |
| **Salary** | Month selector, per-employee hours × rate, advances with a per-row deduct toggle, live net, bulk generate for the selected rows, and a Pending → Paid status dropdown. |

Dark mode is supported throughout and is remembered across sessions.

---

## 6. Deployment (free tiers)

### 6.1 Database — pick one

| Provider | Notes |
|---|---|
| **Neon** | `neon.tech` → new project → copy the pooled connection string. |
| **Supabase** | `supabase.com` → Project Settings → Database → URI. |
| **Render PostgreSQL** | Created automatically by `render.yaml`. Free instances expire after 90 days. |

Append `?schema=ems&sslmode=require` to the connection string.

### 6.2 Backend on Render

Blueprint (recommended) — push the repo, then at
[dashboard.render.com/blueprints](https://dashboard.render.com/blueprints) point
Render at `render.yaml`. It provisions the web service and a free database.

Manual setup — New → Web Service:

| Setting | Value |
|---|---|
| Root directory | `backend` |
| Build command | `npm ci && npm run build` |
| Start command | `npx prisma migrate deploy && npm run start` |
| Health check path | `/health` |

Environment: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (long random),
`CORS_ORIGIN` = your frontend URL.

Seed the admin once from the Render shell:

```bash
SEED_DEMO=false SEED_ADMIN_PASSWORD='<a strong password>' npm run seed
```

> Free Render services sleep after inactivity — the first request may take ~30s.
> The free disk is **ephemeral**: uploaded advance attachments are lost on
> redeploy. For durable attachments, mount a Render disk or switch
> `src/middleware/upload.ts` to S3/Cloudinary.

### 6.3 Frontend on Vercel

New Project → import the repo:

| Setting | Value |
|---|---|
| Root directory | `frontend` |
| Framework | Vite (auto-detected) |
| Build command | `npm run build` |
| Output directory | `dist` |

Add environment variable `VITE_API_URL=https://<your-api>.onrender.com` (no
trailing `/api`), then redeploy. `vercel.json` already rewrites all routes to
`index.html` for client-side routing.

### 6.4 Frontend on Netlify (alternative)

`netlify.toml` is included with `base = "frontend"`, `publish = "dist"` and the
SPA redirect. Set `VITE_API_URL` under Site settings → Environment variables.

### 6.5 After the first deploy

1. Set the backend's `CORS_ORIGIN` to the exact frontend origin (no trailing slash).
2. Sign in and change the admin password.
3. Confirm `https://<your-api>.onrender.com/health` returns `{"status":"ok"}`.

---

## 7. Scripts

**backend**

| Script | Purpose |
|---|---|
| `npm run dev` | tsx watch mode |
| `npm run build` | `prisma generate` + `tsc` |
| `npm start` | run the compiled server |
| `npm run typecheck` | types only |
| `npm run prisma:migrate` / `prisma:deploy` | dev / production migrations |
| `npm run prisma:studio` | browse the database |
| `npm run seed` | admin + optional demo data |

**frontend**

| Script | Purpose |
|---|---|
| `npm run dev` | Vite dev server on 7777 |
| `npm run build` | typecheck + production build |
| `npm run preview` | serve the build locally |

---

## 8. Security notes

- Passwords are bcrypt-hashed; the API never returns a hash.
- All input is validated with Zod; Prisma parameterises every query.
- `helmet` sets security headers; CORS is an explicit allowlist.
- Salary amounts are **always** recomputed server-side — the client only chooses
  which employees to generate and whether advances are deducted.
- Uploads are limited by MIME type and size, stored with generated filenames.
- Before going live: set a strong `JWT_SECRET`, keep `AUTH_REQUIRED=true`, and
  replace `CORS_ORIGIN=*` with your real frontend origin.
