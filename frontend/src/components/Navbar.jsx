import { Link, useLocation } from "react-router-dom";

export default function Navbar() {
  const { pathname } = useLocation();
  return (
    <nav className="navbar navbar-expand navbar-dark bg-dark px-4">
      <span className="navbar-brand fw-bold">⚡ SmartPOS</span>
      <div className="navbar-nav ms-3">
        <Link
          className={`nav-link ${pathname === "/checkout" ? "active" : ""}`}
          to="/checkout"
        >
          <i className="bi bi-bag me-1" />
          Checkout
        </Link>
        <Link
          className={`nav-link ${pathname === "/dashboard" ? "active" : ""}`}
          to="/dashboard"
        >
          <i className="bi bi-bar-chart me-1" />
          Dashboard
        </Link>
        <Link
          className={`nav-link ${pathname === "/orders" ? "active" : ""}`}
          to="/orders"
        >
          <i className="bi bi-receipt me-1" />
          Orders
        </Link>
      </div>
    </nav>
  );
}
