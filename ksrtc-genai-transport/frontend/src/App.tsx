import { Route, Routes } from "react-router-dom";
import PublicLayout from "./layouts/PublicLayout";
import AdminLayout from "./layouts/AdminLayout";
import Home from "./pages/Home";
import Booking from "./pages/Booking";
import Safety from "./pages/Safety";
import Assistant from "./pages/Assistant";
import Search from "./pages/Search";
import { RouteDetail, RouteList } from "./pages/Routes";
import LiveTracking from "./pages/LiveTracking";
import Saved from "./pages/Saved";
import About from "./pages/About";
import Account from "./pages/Account";
import { Login } from "./pages/Auth";
import Dashboard from "./pages/admin/Dashboard";
import RoutesAdmin from "./pages/admin/RoutesAdmin";
import { FaresAdmin, SchedulesAdmin, ServicesAdmin, StopsAdmin } from "./pages/admin/Resources";
import ImportData from "./pages/admin/ImportData";
import History from "./pages/admin/History";
import BookingRequests from "./pages/admin/BookingRequests";
import { EmptyState } from "./components/ui";
import { Link } from "react-router-dom";

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="booking" element={<Booking />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="search" element={<Search />} />
        <Route path="routes" element={<RouteList />} />
        <Route path="routes/:id" element={<RouteDetail />} />
        <Route path="tracking" element={<LiveTracking />} />
        <Route path="safety" element={<Safety />} />
        <Route path="saved" element={<Saved />} />
        <Route path="about" element={<About />} />
        <Route path="account" element={<Account />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Login />} />
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="routes" element={<RoutesAdmin />} />
          <Route path="services" element={<ServicesAdmin />} />
          <Route path="stops" element={<StopsAdmin />} />
          <Route path="schedules" element={<SchedulesAdmin />} />
          <Route path="fares" element={<FaresAdmin />} />
          <Route path="import" element={<ImportData />} />
          <Route path="history" element={<History />} />
          <Route path="booking-requests" element={<BookingRequests />} />
        </Route>
        <Route path="*" element={<div className="wrap section"><EmptyState title="Page not found" action={<Link className="btn btn-dark" to="/">Go home</Link>}>That page does not exist.</EmptyState></div>} />
      </Route>
    </Routes>
  );
}
