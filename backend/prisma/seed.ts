/**
 * Seeds an admin account and (optionally) demo payroll data.
 * Run: npm run seed        — admin + demo employees/attendance/advances
 *      SEED_DEMO=false npm run seed  — admin account only
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config();

const prisma = new PrismaClient();

const ADMIN_USERNAME = process.env.SEED_ADMIN_USERNAME ?? 'rraj';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? '246405';
const ADMIN_NAME = process.env.SEED_ADMIN_NAME ?? 'Administrator';
const SEED_DEMO = (process.env.SEED_DEMO ?? 'true').toLowerCase() !== 'false';

const DEMO_EMPLOYEES = [
  { seq: 1, name: 'Ramesh Patel', role: 'Supervisor', contactNo: '9876543210', hourlyRate: 180, bankName: 'HDFC Bank', ifscCode: 'HDFC0001234', accountNumber: '50100123456789' },
  { seq: 2, name: 'Suresh Kumar', role: 'Worker', contactNo: '9876543211', hourlyRate: 120, bankName: 'SBI', ifscCode: 'SBIN0004567', accountNumber: '30987654321' },
  { seq: 3, name: 'Anita Sharma', role: 'Operator', contactNo: '9876543212', hourlyRate: 140, bankName: 'ICICI Bank', ifscCode: 'ICIC0007890', accountNumber: '004301567890' },
  { seq: 4, name: 'Mahesh Joshi', role: 'Worker', contactNo: '9876543213', hourlyRate: 110, bankName: 'Axis Bank', ifscCode: 'UTIB0002345', accountNumber: '918010012345678' },
  { seq: 5, name: 'Priya Desai', role: 'Accountant', contactNo: '9876543214', hourlyRate: 200, bankName: 'Kotak Bank', ifscCode: 'KKBK0006789', accountNumber: '7412589630' },
];

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

async function main() {
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const admin = await prisma.user.upsert({
    where: { username: ADMIN_USERNAME },
    update: { name: ADMIN_NAME, role: 'ADMIN' },
    create: { username: ADMIN_USERNAME, passwordHash, name: ADMIN_NAME, role: 'ADMIN' },
  });
  console.log(`Admin ready: ${admin.username} (password: ${ADMIN_PASSWORD})`);

  if (!SEED_DEMO) {
    console.log('SEED_DEMO=false — skipping demo data.');
    return;
  }

  // Employees have no business key any more, so re-runs match on the contact
  // number — unique per demo person — instead of upserting on a code.
  const employees = [];
  for (const { seq, ...demo } of DEMO_EMPLOYEES) {
    const existing = await prisma.employee.findFirst({ where: { contactNo: demo.contactNo } });
    employees.push(
      existing ??
        (await prisma.employee.create({
          data: {
            ...demo,
            joiningDate: new Date(Date.UTC(2023, 3, 1)),
            dateOfBirth: new Date(Date.UTC(1995, 5, 15)),
            status: 'Y',
          },
        })),
    );
    void seq;
  }
  console.log(`Employees ready: ${employees.length}`);

  // Give every demo employee a login of their own: emp<n> / employee123.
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
  console.log(`Employee logins ready: emp1…emp${employees.length} (password: ${employeePassword})`);

  // Attendance for the current month up to today, weekdays only.
  const now = new Date();
  const month = now.getUTCMonth();
  const year = now.getUTCFullYear();
  const lastDay = Math.min(now.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());

  let attendanceCount = 0;
  for (const employee of employees) {
    for (let day = 1; day <= lastDay; day += 1) {
      const date = new Date(Date.UTC(year, month, day));
      if (date.getUTCDay() === 0) continue; // Sunday off

      const overtime = Math.random() < 0.25 ? 1 : 0;
      const startTime = '09:00';
      const endTime = overtime ? '19:00' : '18:00';
      const lunchHours = 1;
      const totalWorkingHours = round2((overtime ? 10 : 9) - lunchHours);

      await prisma.attendance.upsert({
        where: { employeeId_date: { employeeId: employee.id, date } },
        update: {},
        create: { employeeId: employee.id, date, startTime, endTime, lunchHours, totalWorkingHours },
      });
      attendanceCount += 1;
    }
  }
  console.log(`Attendance rows ready: ${attendanceCount}`);

  const demoAdvances = [
    { employee: employees[0], amount: 5000, type: 'CASH', note: 'Festival advance', day: 5 },
    { employee: employees[1], amount: 3000, type: 'ONLINE', note: 'Medical', day: 8 },
    { employee: employees[2], amount: 2500, type: 'CASH', note: 'Personal', day: 12 },
  ];
  for (const advance of demoAdvances) {
    const day = Math.min(advance.day, lastDay);
    const dateTime = new Date(Date.UTC(year, month, day));
    // Advances have no voucher number now, so a re-run matches on the employee
    // and the exact timestamp rather than upserting on a code.
    const existing = await prisma.advance.findFirst({
      where: { employeeId: advance.employee.id, dateTime },
    });
    if (existing) continue;

    await prisma.advance.create({
      data: {
        employeeId: advance.employee.id,
        dateTime,
        amount: advance.amount,
        note: advance.note,
        type: advance.type,
      },
    });
  }
  console.log(`Advances ready: ${demoAdvances.length}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
