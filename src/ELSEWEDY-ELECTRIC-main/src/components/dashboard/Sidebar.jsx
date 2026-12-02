import { Link, NavLink, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { clearDemoSession } from "../../services/demoAuth";
import { getUserDisplayName, getUserInitials } from "../../utils/user";
import DashboardIcon from "./DashboardIcons";

function Sidebar({ user, open, onClose }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { projects } = useOutletContext() || {};
  const routeProjectId = location.pathname.match(/^\/user\/projects\/([^/]+)/)?.[1];
  const activeProjectId = routeProjectId || projects?.[0]?.id || "TR-2026-045";
  const navigation = [
    { to: "/user-dashboard", label: "Overview", icon: "overview", end: true },
    { to: "/user/projects", label: "My Projects", icon: "folder" },
    {
      to: `/user/projects/${activeProjectId}/requirements`,
      label: "Requirements",
      icon: "document",
    },
    { to: "/user/ai-assistant", label: "AI Assistant", icon: "sparkles" },
  ];

  const handleLogout = () => {
    clearDemoSession();
    onClose?.();
    navigate("/login");
  };

  return (
    <aside className={`dashboard-sidebar${open ? " is-open" : ""}`}>
      <div className="dashboard-sidebar-brand">
        <Link to="/user-dashboard" className="dashboard-brand-link" onClick={onClose}>
          <span className="dashboard-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path
                d="m13.4 2-8 11h6.2L9.8 22l8.7-12h-6.1L13.4 2Z"
                fill="currentColor"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="dashboard-brand-copy">
            <strong>ELSEWEDYELECTRIC</strong>
            <small>AI Transformer Intelligence</small>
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

      <Link to="/user-dashboard/new-analysis" className="dashboard-new-analysis" onClick={onClose}>
        <DashboardIcon name="plus" size={18} />
        New Analysis
      </Link>

      <nav className="dashboard-nav" aria-label="Dashboard navigation">
        {navigation.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClose}
            className={({ isActive }) => {
              const isProjectRoute = location.pathname.includes("/requirements");
              const active =
                item.label === "My Projects" ? isActive && !isProjectRoute : isActive;
              return `dashboard-nav-link${active ? " is-active" : ""}`;
            }}
          >
            <DashboardIcon name={item.icon} size={19} />
            <span>{item.label}</span>
            {item.label === "AI Assistant" && <span className="dashboard-ai-badge">AI</span>}
          </NavLink>
        ))}
      </nav>

      <div className="dashboard-sidebar-bottom">
        <NavLink
          to="/user-dashboard/settings"
          onClick={onClose}
          className={({ isActive }) =>
            `dashboard-nav-link${isActive ? " is-active" : ""}`
          }
        >
          <DashboardIcon name="settings" size={19} />
          <span>Settings</span>
        </NavLink>

        <div className="dashboard-sidebar-user">
          <span className="dashboard-avatar">{getUserInitials(user)}</span>
          <span className="dashboard-sidebar-user-copy">
            <strong>{getUserDisplayName(user)}</strong>
            <small>{user?.email || "Demo user account"}</small>
          </span>
          <button
            type="button"
            className="dashboard-logout-icon"
            onClick={handleLogout}
            aria-label="Log out"
            title="Log out"
          >
            <DashboardIcon name="logout" size={18} />
          </button>
        </div>
      </div>
    </aside>
  );
}

export default Sidebar;
