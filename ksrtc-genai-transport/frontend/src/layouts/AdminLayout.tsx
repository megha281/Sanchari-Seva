import { NavLink, Navigate, Outlet } from "react-router-dom";
import { LayoutDashboard, Route, Bus, MapPin, Clock, IndianRupee, Upload, History, TicketCheck } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { Skeleton } from "../components/ui";

const ITEMS = [
  ["/admin", "Dashboard", LayoutDashboard, true], ["/admin/routes", "Routes", Route], ["/admin/services", "Services", Bus],
  ["/admin/stops", "Stops", MapPin], ["/admin/schedules", "Schedules", Clock], ["/admin/fares", "Fares", IndianRupee],
  ["/admin/booking-requests", "Booking Requests", TicketCheck],
  ["/admin/import", "Import & Validation", Upload], ["/admin/history", "Dataset History", History],
] as const;

/** UI guard only. Every admin API endpoint is independently enforced by the backend. */
export default function AdminLayout() {
  const { user, isAdmin, loading } = useAuth();
  if (loading) return <div className="wrap section"><Skeleton h={200} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: "/admin" }} />;
  if (!isAdmin) return (
    <div className="wrap section"><div className="card"><h2>Administrator access required</h2><p>Your account does not have permission to manage transportation data.</p></div></div>
  );
  return (
    <div className="admin-shell">
      <nav className="admin-side" aria-label="Administration">
        {ITEMS.map(([to, label, Icon, end]) => (
          <NavLink key={to} to={to} end={!!end} className={({ isActive }) => (isActive ? "active" : "")}><Icon size={18} /> {label}</NavLink>
        ))}
      </nav>
      <div className="admin-main"><Outlet /></div>
    </div>
  );
}
