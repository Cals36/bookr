import { ReactElement } from "react";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { Role } from "./api";
import { useAuth } from "./auth";
import BusinessPage from "./pages/Business";
import Dashboard from "./pages/Dashboard";
import Home from "./pages/Home";
import Login from "./pages/Login";
import MyBookings from "./pages/MyBookings";

// Route guard. This only improves the experience: the server still enforces every
// permission, so hiding a page here is never the real protection.
function RequireRole({ role, children }: { role: Role; children: ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) return <p>Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { user, logout } = useAuth();
  return (
    <>
      <header className="nav">
        <Link to="/" className="brand">Bookr</Link>
        <nav>
          <Link to="/">Browse</Link>
          {user?.role === "CUSTOMER" && <Link to="/my-bookings">My bookings</Link>}
          {user?.role === "OWNER" && <Link to="/dashboard">Dashboard</Link>}
          {user ? (
            <button className="link" onClick={logout}>Log out ({user.name})</button>
          ) : (
            <Link to="/login">Log in</Link>
          )}
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/business/:id" element={<BusinessPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/my-bookings" element={<RequireRole role="CUSTOMER"><MyBookings /></RequireRole>} />
          <Route path="/dashboard" element={<RequireRole role="OWNER"><Dashboard /></RequireRole>} />
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </>
  );
}
