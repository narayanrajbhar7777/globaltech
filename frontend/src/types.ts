/** Y = active, N = inactive — stored as the flag, spelled out in the UI. */
export type EmployeeStatus = 'Y' | 'N';
/** Where an attendance punch was captured. */
export type PunchSource = 'DEVICE' | 'MOBILE';
export type AdvanceType = 'CASH' | 'ONLINE';
export type SalaryStatus = 'GENERATED' | 'PAID';
export type UserRole = 'ADMIN' | 'EMPLOYEE';

export interface AuthUser {
  id: number;
  username: string;
  name: string;
  role: UserRole;
  /** Set for EMPLOYEE accounts — the staff record they may read. */
  employeeId: number | null;
}

export interface EmployeeLogin {
  id: number;
  username: string;
  role: UserRole;
}

export interface Employee {
  id: number;
  name: string;
  role: string | null;
  contactNo: string;
  joiningDate: string;
  /** Null only for records created before the field existed. */
  dateOfBirth: string | null;
  accountNumber: string | null;
  ifscCode: string | null;
  bankName: string | null;
  hourlyRate: number;
  status: EmployeeStatus;
  createdAt: string;
  updatedAt: string;
  /** Present on GET /employees/:id when the employee has a login. */
  user?: EmployeeLogin | null;
}

export interface EmployeeRef {
  id: number;
  name: string;
  status?: EmployeeStatus;
}

export interface DailyAttendanceRow {
  employeeId: number;
  name: string;
  role: string | null;
  status: EmployeeStatus;
  hourlyRate: number;
  attendanceId: number | null;
  startTime: string;
  endTime: string;
  inSource: PunchSource | null;
  outSource: PunchSource | null;
  lunchHours: number;
  totalWorkingHours: number;
}

export interface DailyAttendanceResponse {
  date: string;
  records: DailyAttendanceRow[];
  saved?: number;
  cleared?: number;
}

/** One punch log entry: an employee's in/out for a single day. */
export interface MonthlyAttendanceEntry {
  id: number;
  /** YYYY-MM-DD. */
  date: string;
  employeeId: number;
  name: string;
  role: string | null;
  status: EmployeeStatus;
  startTime: string;
  endTime: string;
  inSource: PunchSource | null;
  outSource: PunchSource | null;
  lunchHours: number;
  totalWorkingHours: number;
}

export interface MonthlyAttendanceResponse {
  month: number;
  year: number;
  daysInMonth: number;
  entries: MonthlyAttendanceEntry[];
  totals: {
    entries: number;
    employees: number;
    totalHours: number;
    devicePunches: number;
    mobilePunches: number;
  };
}

/** Resources the maintenance screen can bulk-delete. */
export type MaintenanceResource = 'employees' | 'attendance' | 'advances' | 'salaries';

/** Child rows removed alongside an employee, via the FK cascade. */
export interface MaintenanceCascade {
  attendance: number;
  advances: number;
  salaries: number;
  logins: number;
}

/** Row counts and date spans behind the maintenance screen. */
export interface MaintenanceStats {
  employees: { total: number; active: number; inactive: number };
  /** YYYY-MM-DD bounds, null when nothing is recorded. */
  attendance: { total: number; earliest: string | null; latest: string | null };
  advances: { total: number; earliest: string | null; latest: string | null };
  salaries: { total: number; earliestYear: number | null; latestYear: number | null };
}

/** How many rows a delete with the given scope would remove. */
export interface MaintenancePreview {
  resource: MaintenanceResource;
  count: number;
  scope: 'all' | 'range';
  from: string | null;
  to: string | null;
  /** Phrase the server will demand back before it deletes anything. */
  confirmPhrase: string;
  cascade?: MaintenanceCascade;
}

export interface MaintenanceResult {
  success: true;
  resource: MaintenanceResource;
  deleted: number;
  scope: 'all' | 'range';
  from: string | null;
  to: string | null;
  cascade?: MaintenanceCascade;
}

export interface Advance {
  id: number;
  employeeId: number;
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
  employeeId: number;
  name: string;
  role: string | null;
  status: EmployeeStatus;
  totalAmount: number;
  count: number;
  lastDate: string | null;
}

export interface SalaryRow {
  employeeId: number;
  name: string;
  role: string | null;
  status: EmployeeStatus;
  rate: number;
  workingHours: number;
  daysPresent: number;
  grossAmount: number;
  advanceAmount: number;
  netAmount: number;
  salaryId: number | null;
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
  skipped?: { employeeId: number; name: string; reason: string }[];
}

/** Echoed back by every dashboard section so the UI can label what it drew. */
interface ResolvedPeriod {
  scope: 'day' | 'month' | 'year';
  /** Only set when `scope` is 'day'. */
  day: number | null;
  /** Null when `scope` is 'year'. */
  month: number | null;
  year: number;
}

export interface DashboardResponse {
  employees: { active: number; inactive: number; total: number };
  attendance: ResolvedPeriod & {
    granularity: 'day' | 'month';
    /** Month the chart spans when a single day is selected. */
    chartMonth: number | null;
    totalHours: number;
    entries: number;
    presentToday: number;
    presentInRange: number;
    series: { key: string; label: string; present: number; hours: number }[];
  };
  advances: {
    /** Advance totals ignore every filter — they cover each entry ever made. */
    scope: 'all-time';
    total: number;
    count: number;
    cashTotal: number;
    onlineTotal: number;
  };
  salary: ResolvedPeriod & {
    generatedCount: number;
    paidCount: number;
    paidAmount: number;
    pendingCount: number;
    pendingAmount: number;
    grossAmount: number;
    series: { month: number; year: number; label: string; netAmount: number; paidAmount: number }[];
  };
}

export type AdvanceChartGroupBy = 'day' | 'month' | 'year' | 'employee';

export interface AdvanceChartResponse extends ResolvedPeriod {
  groupBy: AdvanceChartGroupBy;
  total: number;
  count: number;
  series: { key: string; label: string; value: number; detail?: string }[];
}
