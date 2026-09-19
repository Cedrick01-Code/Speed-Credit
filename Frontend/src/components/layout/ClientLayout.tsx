import { Outlet, Navigate } from "react-router";
import ClientSidebar from "./ClientSidebar";
import { useAuth } from "../../contexts/AuthContext";

export default function ClientLayout() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <div className="min-h-screen bg-[#0b1120] flex items-center justify-center"><div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "CLIENT") return <Navigate to="/admin/dashboard" replace />;

  return (
    <div className="flex min-h-screen bg-[#0b1120]">
      <ClientSidebar />
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
