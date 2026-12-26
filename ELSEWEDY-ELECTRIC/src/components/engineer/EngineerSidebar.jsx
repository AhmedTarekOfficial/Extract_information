import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { logoutApi } from "../../services/api";
import { clearAuthSession } from "../../services/auth";
import { getUserDisplayName } from "../../utils/user";
import DashboardIcon from "../dashboard/DashboardIcons";

function EngineerSidebar({ user, open, onClose, projects = [] }) {
  const navigate = useNavigate();
  const location = useLocation();
  const routeId = location.pathname.match(/^\/engineer\/requests\/([^/]+)/)?.[1];
  const activeId = routeId || projects?.[0]?.id || null;

  const navigation = [
    { to: "/engineer/requests", label: "Client Requests", end: true },
    ...(activeId
      ? [
          {
            to: `/engineer/requests/${activeId}`,
            label: "Technical Brief & BOM",
            end: false,
          },
        ]
      : []),
  ];

  const handleLogout = async () => {
    try {
      await logoutApi();
    } catch {
      // Clear local session regardless
    }
    clearAuthSession();
    onClose?.();
    navigate("/login", { replace: true });
  };

  return (
    <aside className={`dashboard-sidebar is-dark eng-sidebar${open ? " is-open" : ""}`}>
      <div className="dashboard-sidebar-brand">
        <Link to="/engineer/requests" className="dashboard-brand-link" onClick={onClose}>
          <span className="dashboard-brand-copy-dark">
            <span className="dashboard-brand-title-row">
              <svg className="dashboard-brand-bolt" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="m13.4 2-8 11h6.2L9.8 22l8.7-12h-6.1L13.4 2Z"
                  fill="currentColor"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
              </svg>
              <strong>ELSEWEDYELECTRIC</strong>
            </span>
            <small>Engineer Workbench</small>
          </span>
        </Link>
        <button
          type="button"
          className="dashboard-sidebar-close"
          onClick={onClose}
          aria-label="Close navigation"
        >
          <DashboardIcon name="close" />
        </button>
      </div>

      <div className="eng-sidebar-badge">
        <span className="eng-sidebar-dot" />
        <span>Transformer Engineering</span>
      </div>

      <nav className="dashboard-nav" aria-label="Engineer navigation">
        {navigation.map((item) => (
          <NavLink
            key={item.label}
            to={item.to}
            end={item.end}
            onClick={onClose}
            className={({ isActive }) =>
              `dashboard-nav-link${isActive ? " is-active" : ""}`
            }
          >
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="dashboard-sidebar-bottom">
        <NavLink
          to="/engineer/settings"
          onClick={onClose}
          className={({ isActive }) =>
            `dashboard-nav-link${isActive ? " is-active" : ""}`
          }
        >
          <span>Settings</span>
        </NavLink>

        <div className="dashboard-sidebar-user-dark">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
            <span className="dashboard-sidebar-user-copy">
              <strong>{getUserDisplayName(user)}</strong>
              <small>{user?.email || ""}</small>
            </span>
            <button
              type="button"
              className="dashboard-logout-icon"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
            >
              <DashboardIcon name="logout" size={16} />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default EngineerSidebar;
