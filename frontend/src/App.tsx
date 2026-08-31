import { Loader2 } from 'lucide-react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from '@/components/layout/app-layout';
import { useAuth } from '@/context/auth-context';
import AdvanceDetailPage from '@/pages/advance-detail';
import AdvancesPage from '@/pages/advances';
import AttendancePage from '@/pages/attendance';
import DashboardPage from '@/pages/dashboard';
import EmployeesPage from '@/pages/employees';
import LoginPage from '@/pages/login';
import NotFoundPage from '@/pages/not-found';
import SalaryPage from '@/pages/salary';
import SettingsPage from '@/pages/settings';

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

function ProtectedRoutes() {
  const { user, initialising } = useAuth();
  const location = useLocation();

  if (initialising) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <AppLayout />;
}

/** Employee logins have no business on the staff-management screens. */
function AdminOnly({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  const { user, initialising } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={initialising ? <FullScreenLoader /> : user ? <Navigate to="/" replace /> : <LoginPage />}
      />

      <Route element={<ProtectedRoutes />}>
        <Route path="/" element={<DashboardPage />} />
        <Route
          path="/employees"
          element={
            <AdminOnly>
              <EmployeesPage />
            </AdminOnly>
          }
        />
        <Route path="/attendance" element={<AttendancePage />} />
        <Route path="/advances" element={<AdvancesPage />} />
        <Route path="/advances/:employeeId" element={<AdvanceDetailPage />} />
        <Route path="/salary" element={<SalaryPage />} />
        <Route
          path="/settings"
          element={
            <AdminOnly>
              <SettingsPage />
            </AdminOnly>
          }
        />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
