import { createBrowserRouter, Navigate } from "react-router";

import AdminLayout from "./components/layout/AdminLayout";
import ClientLayout from "./components/layout/ClientLayout";

import HomePage from "./pages/public/HomePage";
import LoginPage from "./pages/auth/LoginPage";
import SignupPage from "./pages/auth/SignupPage";

import ClientDashboard from "./pages/client/ClientDashboard";
import ClientLoans from "./pages/client/ClientLoans";
import ClientLoanDetail from "./pages/client/ClientLoanDetail";
import ClientSchedule from "./pages/client/ClientSchedule";
import ClientPayments from "./pages/client/ClientPayments";
import ClientNotifications from "./pages/client/ClientNotifications";
import ClientProfile from "./pages/client/ClientProfile";
import ClientSecurity from "./pages/client/ClientSecurity";

import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminClients from "./pages/admin/AdminClients";
import AdminClientDetail from "./pages/admin/AdminClientDetail";
import AdminLoans from "./pages/admin/AdminLoans";
import AdminCreateLoan from "./pages/admin/AdminCreateLoan";
import AdminLoanDetail from "./pages/admin/AdminLoanDetail";
import AdminRepayments from "./pages/admin/AdminRepayments";
import AdminOverdue from "./pages/admin/AdminOverdue";
import AdminReports from "./pages/admin/AdminReports";
import AdminAuditLogs from "./pages/admin/AdminAuditLogs";
import AdminSettings from "./pages/admin/AdminSettings";
import AdminNotifications from "./pages/admin/AdminNotifications";

export const router = createBrowserRouter([
  { path: "/", Component: HomePage },
  { path: "/login", Component: LoginPage },
  { path: "/signup", Component: SignupPage },
  { path: "/forgot-password", Component: LoginPage },

  {
    path: "/client",
    Component: ClientLayout,
    children: [
      { index: true, element: <Navigate to="/client/dashboard" replace /> },
      { path: "dashboard", Component: ClientDashboard },
      { path: "loans", Component: ClientLoans },
      { path: "loans/:loanId", Component: ClientLoanDetail },
      { path: "schedule", Component: ClientSchedule },
      { path: "payments", Component: ClientPayments },
      { path: "notifications", Component: ClientNotifications },
      { path: "profile", Component: ClientProfile },
      { path: "security", Component: ClientSecurity },
    ],
  },

  {
    path: "/admin",
    Component: AdminLayout,
    children: [
      { index: true, element: <Navigate to="/admin/dashboard" replace /> },
      { path: "dashboard", Component: AdminDashboard },
      { path: "clients", Component: AdminClients },
      { path: "clients/:clientId", Component: AdminClientDetail },
      { path: "loans", Component: AdminLoans },
      { path: "loans/create", Component: AdminCreateLoan },
      { path: "loans/:loanId", Component: AdminLoanDetail },
      { path: "repayments", Component: AdminRepayments },
      { path: "overdue", Component: AdminOverdue },
      { path: "reports", Component: AdminReports },
      { path: "notifications", Component: AdminNotifications },
      { path: "audit-logs", Component: AdminAuditLogs },
      { path: "settings", Component: AdminSettings },
    ],
  },

  { path: "*", element: <Navigate to="/" replace /> },
]);
