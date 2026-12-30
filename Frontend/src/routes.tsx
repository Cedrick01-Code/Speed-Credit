import { createBrowserRouter, Navigate } from "react-router"

import AdminLayout from "./components/layout/AdminLayout"
import ClientLayout from "./components/layout/ClientLayout"
import SecurityLayout from "./components/layout/SecurityLayout"

import HomePage from "./pages/public/HomePage"
import SystemGuide from "./pages/public/SystemGuide"
import LoginPage from "./pages/auth/LoginPage"
import SignupPage from "./pages/auth/SignupPage"

import ClientDashboard from "./pages/client/ClientDashboard"
import ClientLoans from "./pages/client/ClientLoans"
import ClientLoanDetail from "./pages/client/ClientLoanDetail"
import ClientLoanApplication from "./pages/client/ClientLoanApplication"
import ClientSchedule from "./pages/client/ClientSchedule"
import ClientPayments from "./pages/client/ClientPayments"
import ClientPaymentEvidence from "./pages/client/ClientPaymentEvidence"
import ClientNotifications from "./pages/client/ClientNotifications"
import ClientProfile from "./pages/client/ClientProfile"
import ClientSecurity from "./pages/client/ClientSecurity"
import ClientAssistant from "./pages/client/ClientAssistant"

import AdminDashboard from "./pages/admin/AdminDashboard"
import AdminClients from "./pages/admin/AdminClients"
import AdminClientDetail from "./pages/admin/AdminClientDetail"
import AdminLoans from "./pages/admin/AdminLoans"
import AdminCreateLoan from "./pages/admin/AdminCreateLoan"
import AdminLoanDetail from "./pages/admin/AdminLoanDetail"
import AdminRepayments from "./pages/admin/AdminRepayments"
import AdminPaymentEvidence from "./pages/admin/AdminPaymentEvidence"
import AdminOverdue from "./pages/admin/AdminOverdue"
import AdminReports from "./pages/admin/AdminReports"
import AdminSettings from "./pages/admin/AdminSettings"
import AdminNotifications from "./pages/admin/AdminNotifications"
import AdminMessages from "./pages/admin/AdminMessages"

import SecurityDashboard from "./pages/security/SecurityDashboard"
import LocationGate from "./components/LocationGate"

function GatedLogin() { return <LocationGate><LoginPage /></LocationGate> }
function GatedSignup() { return <LocationGate><SignupPage /></LocationGate> }

export const router = createBrowserRouter([
  { path: "/", Component: HomePage },
  { path: "/guide", Component: SystemGuide },
  { path: "/login", Component: GatedLogin },
  { path: "/signup", Component: GatedSignup },
  { path: "/forgot-password", Component: LoginPage },
  { path: "/verify", Component: LoginPage },
  { path: "/reset-password", Component: LoginPage },
  { path: "/Loanadmin/login", Component: GatedLogin },
  { path: "/Maverickbugs/login", Component: GatedLogin },

  {
    path: "/client",
    Component: ClientLayout,
    children: [
      { index: true, element: <Navigate to="/client/dashboard" replace /> },
      { path: "dashboard", Component: ClientDashboard },
      { path: "loans", Component: ClientLoans },
      { path: "loans/:loanId", Component: ClientLoanDetail },
      { path: "apply", Component: ClientLoanApplication },
      { path: "schedule", Component: ClientSchedule },
      { path: "payment-evidence", Component: ClientPaymentEvidence },
      { path: "payments", Component: ClientPayments },
      { path: "notifications", Component: ClientNotifications },
      { path: "profile", Component: ClientProfile },
      { path: "security", Component: ClientSecurity },
      { path: "assistant", Component: ClientAssistant },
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
      { path: "payment-evidence", Component: AdminPaymentEvidence },
      { path: "overdue", Component: AdminOverdue },
      { path: "reports", Component: AdminReports },
      { path: "notifications", Component: AdminNotifications },
      { path: "messages", Component: AdminMessages },
      { path: "settings", Component: AdminSettings },
    ],
  },

  {
    path: "/Loanadmin",
    Component: AdminLayout,
    children: [
      { index: true, element: <Navigate to="/Loanadmin/dashboard" replace /> },
      { path: "dashboard", Component: AdminDashboard },
      { path: "customers", Component: AdminClients },
      { path: "customers/:id", Component: AdminClientDetail },
      { path: "loans", Component: AdminLoans },
      { path: "loans/:loanId", Component: AdminLoanDetail },
      { path: "applications", Component: AdminLoans },
      { path: "payments", Component: AdminRepayments },
      { path: "payment-evidence", Component: AdminPaymentEvidence },
      { path: "overdue", Component: AdminOverdue },
      { path: "reports", Component: AdminReports },
      { path: "notifications", Component: AdminNotifications },
      { path: "messages", Component: AdminMessages },
      { path: "settings", Component: AdminSettings },
    ],
  },

  {
    path: "/Maverickbugs",
    Component: SecurityLayout,
    children: [
      {
        index: true,
        element: <Navigate to="/Maverickbugs/dashboard" replace />,
      },
      { path: "dashboard", Component: SecurityDashboard },
      { path: "users", Component: SecurityDashboard },
      { path: "loan-admins", Component: SecurityDashboard },
      { path: "sessions", Component: SecurityDashboard },
      { path: "security-events", Component: SecurityDashboard },
      { path: "security-alerts", Component: SecurityDashboard },
      { path: "controls", Component: SecurityDashboard },
      { path: "backups", Component: SecurityDashboard },
      { path: "whatsapp", Component: SecurityDashboard },
    ],
  },

  { path: "*", element: <Navigate to="/" replace /> },
])
