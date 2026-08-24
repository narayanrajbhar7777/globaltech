export type EmployeeStatus = 'ACTIVE' | 'INACTIVE';
export type AdvanceType = 'CASH' | 'ONLINE';
export type SalaryStatus = 'GENERATED' | 'PAID';

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: string;
}

export interface Employee {
  id: string;
  code: string;
  name: string;
  role: string | null;
  contactNo: string;
  joiningDate: string;
  accountNumber: string | null;
  ifscCode: string | null;
  bankName: string | null;
  hourlyRate: number;
  status: EmployeeStatus;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeRef {
  id: string;
  code: string;
  name: string;
  status?: EmployeeStatus;
}

export interface DailyAttendanceRow {
  employeeId: string;
  code: string;
  name: string;
  role: string | null;
  status: EmployeeStatus;
  hourlyRate: number;
  attendanceId: string | null;
  startTime: string;
  endTime: string;
  lunchHours: number;
  totalWorkingHours: number;
}

export interface DailyAttendanceResponse {
  date: string;
  records: DailyAttendanceRow[];
  saved?: number;
  cleared?: number;
}

export interface MonthlyAttendanceRow {
  employeeId: string;
  code: string;
  name: string;
  role: string | null;
  status: EmployeeStatus;
  hourlyRate: number;
  days: Record<string, number>;
  totalHours: number;
  daysPresent: number;
}

export interface MonthlyAttendanceResponse {
  month: number;
  year: number;
  daysInMonth: number;
  employees: MonthlyAttendanceRow[];
}

export interface Advance {
  id: string;
  code: string;
  employeeId: string;
  employee: EmployeeRef;
  dateTime: string;
  amount: number;
  note: string | null;
  type: AdvanceType;
  attachmentPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdvanceSummaryRow {
  employeeId: string;
  code: string;
  name: string;
  role: string | null;
  status: EmployeeStatus;
  totalAmount: number;
  count: number;
  lastDate: string | null;
}

export interface SalaryRow {
  employeeId: string;
  code: string;
  name: string;
  role: string | null;
  status: EmployeeStatus;
  rate: number;
  workingHours: number;
  daysPresent: number;
  grossAmount: number;
  advanceAmount: number;
  netAmount: number;
  salaryId: string | null;
  salaryStatus: SalaryStatus | null;
  deductAdvance: boolean;
  generated: boolean;
}

export interface SalaryTotals {
  employees: number;
  workingHours: number;
  grossAmount: number;
  advanceAmount: number;
  netAmount: number;
}

export interface SalarySummaryResponse {
  month: number;
  year: number;
  rows: SalaryRow[];
  totals: SalaryTotals;
  generated?: number;
  skipped?: { employeeId: string; name: string; reason: string }[];
}

export interface DashboardResponse {
  range: { from: string; to: string; days: number; granularity: 'day' | 'month' };
  /** Year covered by the Jan–Dec salary and advance charts. */
  chartYear: number;
  employees: { active: number; inactive: number; total: number };
  attendance: {
    totalHours: number;
    entries: number;
    presentToday: number;
    presentInRange: number;
    series: { key: string; label: string; present: number; hours: number }[];
  };
  advances: {
    total: number;
    count: number;
    cashTotal: number;
    onlineTotal: number;
    recent: Advance[];
    series: { month: number; year: number; label: string; total: number }[];
  };
  salary: {
    generatedCount: number;
    paidCount: number;
    paidAmount: number;
    pendingCount: number;
    pendingAmount: number;
    grossAmount: number;
    series: { month: number; year: number; label: string; netAmount: number; paidAmount: number }[];
  };
}
