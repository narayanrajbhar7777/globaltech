import { CalendarCheck, HandCoins, LayoutDashboard, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, description: 'Overview of this month' },
  { to: '/employees', label: 'Employees', icon: Users, description: 'Staff records and bank details' },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck, description: 'Daily hours and monthly grid' },
  { to: '/advances', label: 'Advances', icon: HandCoins, description: 'Cash and online advances' },
  { to: '/salary', label: 'Salary', icon: Wallet, description: 'Generate and track payouts' },
];
