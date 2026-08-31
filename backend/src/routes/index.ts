import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import advanceRoutes from './advance.routes';
import attendanceRoutes from './attendance.routes';
import authRoutes from './auth.routes';
import dashboardRoutes from './dashboard.routes';
import employeeRoutes from './employee.routes';
import maintenanceRoutes from './maintenance.routes';
import salaryRoutes from './salary.routes';

const router = Router();

router.use('/auth', authRoutes);

// Everything below requires a valid bearer token (unless AUTH_REQUIRED=false).
router.use('/dashboard', requireAuth, dashboardRoutes);
router.use('/employees', requireAuth, employeeRoutes);
router.use('/attendance', requireAuth, attendanceRoutes);
router.use('/advances', requireAuth, advanceRoutes);
router.use('/salary', requireAuth, salaryRoutes);
// Bulk deletes — admin-only, enforced inside the router itself.
router.use('/maintenance', requireAuth, maintenanceRoutes);

export default router;
