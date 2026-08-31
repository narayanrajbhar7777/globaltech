/**
 * Fills the current year with demo payroll data so the dashboard charts have
 * something to plot in every grouping (day / month / year / employee).
 *
 * Run: npm run seed:year              — current year
 *      SEED_YEAR=2025 npm run seed:year
 *
 * Everything is idempotent: attendance and salary upsert on their natural keys
 * and advances are keyed by a deterministic voucher code, so re-running it does
 * not duplicate rows. It never touches the admin account.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config();

const prisma = new PrismaClient();

const YEAR = Number(process.env.SEED_YEAR ?? new Date().getUTCFullYear());
/** Recompute payslips that already exist, instead of leaving them untouched. */
const REFRESH = (process.env.SEED_REFRESH ?? 'false').toLowerCase() === 'true';

/** How many employees the roster should hold. Codes run 1…HEADCOUNT. */
const HEADCOUNT = Math.min(Number(process.env.SEED_HEADCOUNT ?? 30), 30);

/** The original demo five keep their exact details so existing rows still match. */
const NAMED_EMPLOYEES = [
  { seq: 1, name: 'Ramesh Patel', role: 'Supervisor', contactNo: '9876543210', hourlyRate: 180, bankName: 'HDFC Bank', ifscCode: 'HDFC0001234', accountNumber: '50100123456789' },
  { seq: 2, name: 'Suresh Kumar', role: 'Worker', contactNo: '9876543211', hourlyRate: 120, bankName: 'SBI', ifscCode: 'SBIN0004567', accountNumber: '30987654321' },
  { seq: 3, name: 'Anita Sharma', role: 'Operator', contactNo: '9876543212', hourlyRate: 140, bankName: 'ICICI Bank', ifscCode: 'ICIC0007890', accountNumber: '004301567890' },
  { seq: 4, name: 'Mahesh Joshi', role: 'Worker', contactNo: '9876543213', hourlyRate: 110, bankName: 'Axis Bank', ifscCode: 'UTIB0002345', accountNumber: '918010012345678' },
  { seq: 5, name: 'Priya Desai', role: 'Accountant', contactNo: '9876543214', hourlyRate: 200, bankName: 'Kotak Bank', ifscCode: 'KKBK0006789', accountNumber: '7412589630' },
];

const FIRST_NAMES = [
  'Vikram', 'Neha', 'Imran', 'Kavita', 'Deepak', 'Sunita', 'Rahul', 'Pooja', 'Arjun', 'Meena',
  'Sanjay', 'Rekha', 'Nitin', 'Farhan', 'Divya', 'Ganesh', 'Shalini', 'Amit', 'Jyoti', 'Rohit',
  'Manisha', 'Kiran', 'Yogesh', 'Sneha', 'Ashok',
];

const LAST_NAMES = [
  'Rathod', 'Bhatt', 'Shaikh', 'Rane', 'Yadav', 'Gaikwad', 'Mehta', 'Chavan', 'Naik', 'Pawar',
  'Kulkarni', 'Solanki', 'Thakur', 'Ansari', 'Iyer', 'Kadam', 'Deshmukh', 'Verma', 'Pandey', 'More',
  'Sawant', 'Jadhav', 'Salunkhe', 'Parmar', 'Waghmare',
];

const ROLES = [
  { title: 'Welder', rate: 165 },
  { title: 'Fitter', rate: 150 },
  { title: 'Operator', rate: 135 },
  { title: 'Helper', rate: 95 },
  { title: 'Worker', rate: 115 },
  { title: 'Store Keeper', rate: 125 },
  { title: 'Machinist', rate: 155 },
  { title: 'Painter', rate: 130 },
];

const BANKS = [
  { bankName: 'HDFC Bank', ifscPrefix: 'HDFC000' },
  { bankName: 'SBI', ifscPrefix: 'SBIN000' },
  { bankName: 'ICICI Bank', ifscPrefix: 'ICIC000' },
  { bankName: 'Axis Bank', ifscPrefix: 'UTIB000' },
  { bankName: 'Bank of Baroda', ifscPrefix: 'BARB000' },
  { bankName: 'Union Bank', ifscPrefix: 'UBIN053' },
];

const ADVANCE_NOTES = [
  'Festival advance',
  'Medical expense',
  'Family function',
  'School fees',
  'Travel to hometown',
  'House rent',
  'Personal',
  'Tool purchase',
];

/**
 * Deterministic pseudo-random in [0, 1) — the same seed always produces the
 * same dataset, so re-running gives a stable picture instead of a new one.
 */
function random(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

interface RosterEntry {
  /** Generation index only — employees have no business-facing number. */
  seq: number;
  name: string;
  role: string;
  contactNo: string;
  hourlyRate: number;
  bankName: string;
  ifscCode: string;
  accountNumber: string;
  status: string;
}

/** The five hand-written demo staff, topped up to HEADCOUNT with generated ones. */
function buildRoster(): RosterEntry[] {
  const roster: RosterEntry[] = NAMED_EMPLOYEES.slice(0, HEADCOUNT).map((employee) => ({
    ...employee,
    status: 'Y',
  }));

  for (let seq = NAMED_EMPLOYEES.length + 1; seq <= HEADCOUNT; seq += 1) {
    const first = FIRST_NAMES[(seq * 7) % FIRST_NAMES.length];
    const last = LAST_NAMES[(seq * 11) % LAST_NAMES.length];
    const role = ROLES[seq % ROLES.length];
    const bank = BANKS[seq % BANKS.length];
    // ±15% around the role's base rate keeps the salary chart from flat-lining.
    const hourlyRate = Math.round(role.rate * (0.85 + random(seq * 3) * 0.3) * 2) / 2;

    roster.push({
      seq,
      name: `${first} ${last}`,
      role: role.title,
      contactNo: `98765${String(43200 + seq).padStart(5, '0')}`,
      hourlyRate,
      bankName: bank.bankName,
      ifscCode: `${bank.ifscPrefix}${String(1000 + seq * 13).slice(-4)}`,
      accountNumber: String(50100000000000 + seq * 137),
      // A couple of leavers so the Active/Inactive filter has something to do.
      status: seq % 14 === 0 ? 'N' : 'Y',
    });
  }

  return roster;
}

async function main() {
  const now = new Date();
  const isCurrentYear = YEAR === now.getUTCFullYear();
  // Never write attendance into the future.
  const lastMonth = isCurrentYear ? now.getUTCMonth() + 1 : 12;

  console.log(`Seeding demo data for ${YEAR} (through month ${lastMonth})…`);

  // Employees have no business key, so a re-run matches on the contact number
  // — unique per generated person — rather than upserting on a code.
  const employees = [];
  for (const { seq, ...demo } of buildRoster()) {
    const existing = await prisma.employee.findFirst({ where: { contactNo: demo.contactNo } });
    employees.push(
      existing ??
        (await prisma.employee.create({
          data: {
            ...demo,
            joiningDate: new Date(Date.UTC(YEAR - 1, 3, 1)),
            // Spread birthdays across 1985–1999 so the column is never empty.
            dateOfBirth: new Date(Date.UTC(1985 + (seq % 15), seq % 12, 1 + (seq % 27))),
          },
        })),
    );
  }
  console.log(`Employees ready: ${employees.length}`);

  // Logins for the new employees, matching the main seed's convention.
  const employeePassword = process.env.SEED_EMPLOYEE_PASSWORD ?? 'employee123';
  const employeeHash = await bcrypt.hash(employeePassword, 10);
  for (const [index, employee] of employees.entries()) {
    const username = `emp${index + 1}`;
    await prisma.user.upsert({
      where: { username },
      update: { name: employee.name, role: 'EMPLOYEE', employeeId: employee.id },
      create: {
        username,
        passwordHash: employeeHash,
        name: employee.name,
        role: 'EMPLOYEE',
        employeeId: employee.id,
      },
    });
  }

  // ---- Attendance: weekdays of every month so far ----
  const attendanceRows: {
    employeeId: number;
    date: Date;
    startTime: string;
    endTime: string;
    lunchHours: number;
    totalWorkingHours: number;
  }[] = [];

  for (let month = 1; month <= lastMonth; month += 1) {
    const lastDay =
      isCurrentYear && month === lastMonth
        ? now.getUTCDate()
        : daysInMonth(YEAR, month);

    for (const employee of employees) {
      for (let day = 1; day <= lastDay; day += 1) {
        const date = new Date(Date.UTC(YEAR, month - 1, day));
        if (date.getUTCDay() === 0) continue; // Sunday off

        const roll = random(employee.id * 1000 + month * 40 + day);
        if (roll < 0.08) continue; // the odd absence

        const overtime = roll > 0.82;
        const halfDay = roll > 0.08 && roll < 0.13;
        const lunchHours = halfDay ? 0 : 1;
        const startTime = '09:00';
        const endTime = halfDay ? '13:00' : overtime ? '19:00' : '18:00';
        const span = halfDay ? 4 : overtime ? 10 : 9;

        attendanceRows.push({
          employeeId: employee.id,
          date,
          startTime,
          endTime,
          lunchHours,
          totalWorkingHours: round2(span - lunchHours),
        });
      }
    }
  }

  const attendance = await prisma.attendance.createMany({
    data: attendanceRows,
    skipDuplicates: true,
  });
  console.log(`Attendance rows inserted: ${attendance.count} (of ${attendanceRows.length} generated)`);

  // ---- Advances: a handful every month, spread across employees ----
  // Times are derived from year/month/slot, so a re-run finds the same
  // employee + timestamp already present and skips it instead of appending.
  let advancesCreated = 0;
  for (let month = 1; month <= lastMonth; month += 1) {
    // Roughly a third of the roster takes an advance in any given month.
    const perMonth = Math.max(3, Math.round(employees.length / 3) + Math.floor(random(month * 7 + YEAR) * 6) - 2);
    const lastDay =
      isCurrentYear && month === lastMonth ? now.getUTCDate() : daysInMonth(YEAR, month);

    for (let slot = 0; slot < perMonth; slot += 1) {
      const seed = month * 100 + slot;
      const employee = employees[Math.floor(random(seed) * employees.length)];
      const day = 1 + Math.floor(random(seed + 11) * lastDay);
      const hour = 9 + Math.floor(random(seed + 23) * 9);
      const amount = 500 + Math.round((random(seed + 37) * 7500) / 500) * 500;

      // Minutes encode the slot so two advances in one hour stay distinct.
      const dateTime = new Date(Date.UTC(YEAR, month - 1, Math.min(day, lastDay), hour, slot));
      const existing = await prisma.advance.findFirst({
        where: { employeeId: employee.id, dateTime },
      });
      if (existing) continue;

      await prisma.advance.create({
        data: {
          employeeId: employee.id,
          dateTime,
          amount,
          note: ADVANCE_NOTES[Math.floor(random(seed + 53) * ADVANCE_NOTES.length)],
          type: random(seed + 71) > 0.45 ? 'CASH' : 'ONLINE',
        },
      });
      advancesCreated += 1;
    }
  }
  console.log(`Advances inserted: ${advancesCreated}`);

  // ---- Salary: generate every completed month from the seeded attendance ----
  const lastClosedMonth = isCurrentYear ? Math.max(lastMonth - 1, 0) : 12;
  let salaryRows = 0;

  for (let month = 1; month <= lastClosedMonth; month += 1) {
    const start = new Date(Date.UTC(YEAR, month - 1, 1));
    const endExclusive = new Date(Date.UTC(YEAR, month, 1));

    for (const employee of employees) {
      const [hours, advanceTotal] = await Promise.all([
        prisma.attendance.aggregate({
          where: { employeeId: employee.id, date: { gte: start, lt: endExclusive } },
          _sum: { totalWorkingHours: true },
        }),
        prisma.advance.aggregate({
          where: { employeeId: employee.id, dateTime: { gte: start, lt: endExclusive } },
          _sum: { amount: true },
        }),
      ]);

      const workingHours = round2(hours._sum.totalWorkingHours ?? 0);
      if (workingHours <= 0) continue;

      const grossAmount = round2(workingHours * employee.hourlyRate);
      const advanceAmount = round2(advanceTotal._sum.amount ?? 0);
      const netAmount = round2(Math.max(grossAmount - advanceAmount, 0));
      // Older months are settled; the most recent closed month is still pending.
      const status = month < lastClosedMonth ? 'PAID' : 'GENERATED';

      const figures = { rate: employee.hourlyRate, workingHours, grossAmount, advanceAmount, netAmount, status };

      await prisma.salary.upsert({
        where: { employeeId_month_year: { employeeId: employee.id, month, year: YEAR } },
        // Existing payslips are left alone unless SEED_REFRESH asks for a
        // recompute — a re-run must not quietly rewrite real payroll.
        update: REFRESH ? figures : {},
        create: {
          employeeId: employee.id,
          month,
          year: YEAR,
          ...figures,
        },
      });
      salaryRows += 1;
    }
  }
  console.log(`Salary rows ready: ${salaryRows} (months 1–${lastClosedMonth})`);
  console.log('Done.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
