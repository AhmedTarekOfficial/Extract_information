import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
  const navRef = useRef(null);
  const linkRefs = useRef({});
  const [indicator, setIndicator] = useState({ top: 0, height: 0, ready: false });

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

  const isItemActive = (item, isActive) => {
    const isProjectRoute = location.pathname.includes("/requirements");
    return item.label === "My Projects" ? isActive && !isProjectRoute : isActive;
  };

  const updateIndicator = () => {
    const activeKey = navigation.find((item) => {
      if (item.label === "My Projects") {
        return (
          location.pathname.startsWith("/user/projects") &&
          !location.pathname.includes("/requirements")
        );
      }
      if (item.label === "Requirements") {
        return location.pathname.includes("/requirements");
      }
      if (item.label === "Overview") {
        return location.pathname === "/user-dashboard";
      }
      return location.pathname.startsWith(item.to);
    })?.to;

    const activeEl = activeKey ? linkRefs.current[activeKey] : null;
    const navEl = navRef.current;
    if (!activeEl || !navEl) {
      setIndicator((current) => ({ ...current, ready: false }));
      return;
    }

    const navRect = navEl.getBoundingClientRect();
    const linkRect = activeEl.getBoundingClientRect();
    setIndicator({
      top: linkRect.top - navRect.top + navEl.scrollTop,
      height: linkRect.height,
      ready: true,
    });
  };

  useLayoutEffect(() => {
    updateIndicator();
  }, [location.pathname, open, activeProjectId]);

  useEffect(() => {
    window.addEventListener("resize", updateIndicator);
    return () => window.removeEventListener("resize", updateIndicator);
  }, [location.pathname, activeProjectId]);

  const handleLogout = () => {
    clearDemoSession();
    onClose?.();
    navigate("/login");
  };

  return (
    <aside className={`dashboard-sidebar${open ? " is-open" : ""}`}>
      <div className="dashboard-sidebar-glow" aria-hidden="true" />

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

      <nav className="dashboard-nav" aria-label="Dashboard navigation" ref={navRef}>
        <span
          className={`dashboard-nav-indicator${indicator.ready ? " is-ready" : ""}`}
          style={{
            transform: `translate3d(0, ${indicator.top}px, 0)`,
            height: `${indicator.height || 44}px`,
          }}
          aria-hidden="true"
        />

        {navigation.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClose}
            ref={(node) => {
              if (node) linkRefs.current[item.to] = node;
            }}
            className={({ isActive }) =>
              `dashboard-nav-link${isItemActive(item, isActive) ? " is-active" : ""}`
            }
          >
            <span className="dashboard-nav-icon">
              <DashboardIcon name={item.icon} size={19} />
            </span>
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
            `dashboard-nav-link dashboard-nav-link--settings${isActive ? " is-active" : ""}`
          }
        >
          <span className="dashboard-nav-icon">
            <DashboardIcon name="settings" size={19} />
          </span>
          <span>Settings</span>
        </NavLink>

        <div className="dashboard-sidebar-user fly-3d-card">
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
