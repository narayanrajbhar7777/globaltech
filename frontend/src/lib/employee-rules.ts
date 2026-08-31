import type { EmployeeStatus } from '@/types';

/**
 * Field rules for the employee form. These mirror the Zod schema in
 * `backend/src/routes/employee.routes.ts` and the column sizes in
 * `schema.prisma` — the server stays authoritative, this just catches mistakes
 * before a round trip.
 */
export const EMPLOYEE_LIMITS = {
  name: 30,
  /** "Electrician" is 11 characters, so 10 would reject a standard role. */
  role: 12,
  contactNo: 10,
  bankName: 30,
  accountNumber: 20,
  ifscCode: 20,
} as const;

export const ROLE_OPTIONS = ['Welder', 'Fitter', 'Painter', 'Helper', 'Electrician'] as const;

export const STATUS_OPTIONS: { value: EmployeeStatus; label: string }[] = [
  { value: 'Y', label: 'Active' },
  { value: 'N', label: 'Inactive' },
];

export function statusLabel(status: EmployeeStatus): string {
  return status === 'Y' ? 'Active' : 'Inactive';
}

export function isActive(status: EmployeeStatus): boolean {
  return status === 'Y';
}

const NAME_PATTERN = /^[A-Za-z0-9 :-]+$/;

export interface EmployeeFormValues {
  name: string;
  role: string;
  contactNo: string;
  joiningDate: string;
  dateOfBirth: string;
  hourlyRate: string;
  status: EmployeeStatus;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
}

export type EmployeeFormErrors = Partial<Record<keyof EmployeeFormValues, string>>;

/** Keystroke filters — they stop bad input rather than complaining after the fact. */
export const sanitize = {
  /** Letters, digits, spaces, "-" and ":" only. */
  name: (value: string) => value.replace(/[^A-Za-z0-9 :-]/g, '').slice(0, EMPLOYEE_LIMITS.name),
  role: (value: string) => value.slice(0, EMPLOYEE_LIMITS.role),
  digits: (value: string, max: number) => value.replace(/\D/g, '').slice(0, max),
  alphanumeric: (value: string, max: number) =>
    value.replace(/[^A-Za-z0-9]/g, '').slice(0, max).toUpperCase(),
  bankName: (value: string) => value.slice(0, EMPLOYEE_LIMITS.bankName),
  /** Digits with at most one dot and two decimals: 125.37, not 125.375. */
  rate: (value: string) => {
    const cleaned = value.replace(/[^\d.]/g, '');
    const [whole, ...rest] = cleaned.split('.');
    if (!rest.length) return whole.slice(0, 6);
    return `${whole.slice(0, 6)}.${rest.join('').slice(0, 2)}`;
  },
};

/** Returns one message per invalid field; an empty object means the form is valid. */
export function validateEmployee(form: EmployeeFormValues): EmployeeFormErrors {
  const errors: EmployeeFormErrors = {};

  const name = form.name.trim();
  if (!name) errors.name = 'Full name is required';
  else if (name.length > EMPLOYEE_LIMITS.name)
    errors.name = `Cannot exceed ${EMPLOYEE_LIMITS.name} characters`;
  else if (!NAME_PATTERN.test(name))
    errors.name = 'Letters, numbers, spaces, "-" and ":" only';

  const role = form.role.trim();
  if (!role) errors.role = 'Role is required';
  else if (role.length > EMPLOYEE_LIMITS.role)
    errors.role = `Cannot exceed ${EMPLOYEE_LIMITS.role} characters`;

  if (!/^\d{10}$/.test(form.contactNo.trim()))
    errors.contactNo = 'Must be exactly 10 digits';

  if (!form.joiningDate) errors.joiningDate = 'Joining date is required';

  if (!form.dateOfBirth) {
    errors.dateOfBirth = 'Date of birth is required';
  } else {
    const born = new Date(`${form.dateOfBirth}T00:00:00.000Z`).getTime();
    if (Number.isNaN(born)) errors.dateOfBirth = 'Use a valid date';
    else if (born > Date.now()) errors.dateOfBirth = 'Cannot be in the future';
    else if (
      form.joiningDate &&
      born > new Date(`${form.joiningDate}T00:00:00.000Z`).getTime()
    )
      errors.dateOfBirth = 'Must be before the joining date';
  }

  const rate = Number(form.hourlyRate);
  if (!form.hourlyRate.trim() || Number.isNaN(rate)) errors.hourlyRate = 'Hourly rate is required';
  else if (rate < 0) errors.hourlyRate = 'Cannot be negative';
  else if (Math.round(rate * 100) !== rate * 100) errors.hourlyRate = 'At most 2 decimals';

  // Bank details are optional as a block, but each filled field still has rules.
  if (form.bankName.trim().length > EMPLOYEE_LIMITS.bankName)
    errors.bankName = `Cannot exceed ${EMPLOYEE_LIMITS.bankName} characters`;

  const account = form.accountNumber.trim();
  if (account && !/^\d{1,20}$/.test(account))
    errors.accountNumber = `Digits only, up to ${EMPLOYEE_LIMITS.accountNumber}`;

  const ifsc = form.ifscCode.trim();
  if (ifsc && !/^[A-Za-z0-9]{1,20}$/.test(ifsc))
    errors.ifscCode = `Letters and digits only, up to ${EMPLOYEE_LIMITS.ifscCode}`;

  return errors;
}
