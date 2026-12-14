import { createBrowserRouter, Navigate } from 'react-router';
import { ChoosePasswordPage } from '../features/auth/ChoosePasswordPage';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { SignInPage } from '../features/auth/SignInPage';
import { AccountsPage } from '../features/admin/AccountsPage';
import { AdministratorLandingPage } from '../features/admin/AdministratorLandingPage';
import { AuditLogPage } from '../features/admin/AuditLogPage';
import { CategoriesPage } from '../features/admin/CategoriesPage';
import { LocationsPage } from '../features/admin/LocationsPage';
import { SlaTargetsPage } from '../features/admin/SlaTargetsPage';
import { ComplaintDetailPage } from '../features/complaints/ComplaintDetailPage';
import { MyComplaintsPage } from '../features/complaints/MyComplaintsPage';
import { OfficeComplaintsPage } from '../features/complaints/OfficeComplaintsPage';
import { ReportComplaintPage } from '../features/complaints/ReportComplaintPage';
import { DashboardPage } from '../features/manager/DashboardPage';
import { HealthScoresPage } from '../features/manager/HealthScoresPage';
import { ReportsPage } from '../features/manager/ReportsPage';
import { RecurringProblemsPage } from '../features/manager/RecurringProblemsPage';
import { NotificationsPage } from '../features/notifications/NotificationsPage';
import { ResidentLandingPage } from '../features/resident/ResidentLandingPage';
import { MyProfilePage } from '../features/technician/MyProfilePage';
import { TechnicianLandingPage } from '../features/technician/TechnicianLandingPage';
import { TechniciansPage } from '../features/technicians/TechniciansPage';
import { RoleShell } from '../layouts/RoleShell';
import { landingPath, useAuth } from '../lib/auth';

function Home() {
    const { account, loading } = useAuth();
    if (loading) return null;
    return <Navigate to={account ? landingPath[account.role] : '/login'} replace />;
}

export const router = createBrowserRouter([
    { path: '/', element: <Home /> },
    { path: '/login', element: <SignInPage /> },
    // /reset-password and /set-password must match PasswordTokenPurpose::spaPath() on the server.
    { path: '/forgot-password', element: <ForgotPasswordPage /> },
    { path: '/reset-password', element: <ChoosePasswordPage purpose="reset" /> },
    { path: '/set-password', element: <ChoosePasswordPage purpose="setPassword" /> },
    { path: '/resident', element: <RoleShell role="resident" />, children: [
        { path: 'notifications', element: <NotificationsPage /> },
        { index: true, element: <ResidentLandingPage /> },
        { path: 'complaints', element: <MyComplaintsPage /> },
        { path: 'complaints/new', element: <ReportComplaintPage /> },
        { path: 'complaints/:id', element: <ComplaintDetailPage /> },
    ] },
    { path: '/manager', element: <RoleShell role="manager" />, children: [
        { path: 'notifications', element: <NotificationsPage /> },
        { index: true, element: <DashboardPage /> },
        { path: 'complaints', element: <OfficeComplaintsPage basePath="/manager/complaints" /> },
        { path: 'complaints/:id', element: <ComplaintDetailPage /> },
        { path: 'technicians', element: <TechniciansPage /> },
        { path: 'recurring', element: <RecurringProblemsPage /> },
        { path: 'health', element: <HealthScoresPage /> },
        { path: 'reports', element: <ReportsPage /> },
    ] },
    { path: '/technician', element: <RoleShell role="technician" />, children: [
        { path: 'notifications', element: <NotificationsPage /> },
        { index: true, element: <TechnicianLandingPage /> },
        { path: 'complaints/:id', element: <ComplaintDetailPage /> },
        { path: 'profile', element: <MyProfilePage /> },
    ] },
    { path: '/admin', element: <RoleShell role="administrator" />, children: [
        { path: 'notifications', element: <NotificationsPage /> },
        { index: true, element: <AdministratorLandingPage /> },
        { path: 'complaints', element: <OfficeComplaintsPage basePath="/admin/complaints" /> },
        { path: 'complaints/:id', element: <ComplaintDetailPage /> },
        { path: 'users', element: <AccountsPage /> },
        { path: 'locations', element: <LocationsPage /> },
        { path: 'categories', element: <CategoriesPage /> },
        { path: 'sla-targets', element: <SlaTargetsPage /> },
        { path: 'technicians', element: <TechniciansPage /> },
        { path: 'audit-logs', element: <AuditLogPage /> },
        { path: 'dashboard', element: <DashboardPage readOnly /> },
        { path: 'health', element: <HealthScoresPage /> },
    ] },
    { path: '*', element: <Home /> },
]);
