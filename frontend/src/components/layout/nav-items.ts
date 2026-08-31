import { CalendarCheck, HandCoins, LayoutDashboard, Settings, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  description: string;
  /** Hidden from employee logins. */
  adminOnly?: boolean;
  /** Label shown to an employee, when it should read as "mine". */
  employeeLabel?: string;
  employeeDescription?: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    to: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
    description: 'Attendance, advances and payroll at a glance',
    employeeDescription: 'Your hours, advances and pay',
  },
  {
    to: '/employees',
    label: 'Employees',
    icon: Users,
    description: 'Staff records and bank details',
    adminOnly: true,
  },
  {
    to: '/attendance',
    label: 'Attendance',
    icon: CalendarCheck,
    description: 'Daily hours and monthly grid',
    employeeLabel: 'My attendance',
    employeeDescription: 'Your recorded hours',
  },
  {
    to: '/advances',
    label: 'Advances',
    icon: HandCoins,
    description: 'Cash and online advances',
    employeeLabel: 'My advances',
    employeeDescription: 'Advances paid to you',
  },
  {
    to: '/salary',
    label: 'Salary',
    icon: Wallet,
    description: 'Generate and track payouts',
    employeeLabel: 'My salary',
    employeeDescription: 'Your monthly payslips',
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    description: 'Maintenance and bulk data actions',
    adminOnly: true,
  },
];

/** Nav entries visible to the current role, with role-appropriate wording. */
export function navItemsFor(isAdmin: boolean): NavItem[] {
  return NAV_ITEMS.filter((item) => isAdmin || !item.adminOnly).map((item) =>
    isAdmin
      ? item
      : {
          ...item,
          label: item.employeeLabel ?? item.label,
          description: item.employeeDescription ?? item.description,
        },
  );
}
