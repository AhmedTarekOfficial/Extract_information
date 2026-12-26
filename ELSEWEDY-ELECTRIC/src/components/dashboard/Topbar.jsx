import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { logoutApi } from "../../services/api";
import { clearAuthSession } from "../../services/auth";
import { getUserDisplayName } from "../../utils/user";
import DashboardIcon from "./DashboardIcons";

function Topbar({ user, notifications = [], onMenu }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isEngineerWorkspace =
    location.pathname.startsWith("/engineer") || user?.role === "engineer";
  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState("EN");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setNotificationsOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, []);

  const handleSearch = (event) => {
    event.preventDefault();
    const query = search.trim();
    setNotificationsOpen(false);
    setProfileOpen(false);
    const targetBase = isEngineerWorkspace ? "/engineer/requests" : "/user/projects";
    navigate(query ? `${targetBase}?search=${encodeURIComponent(query)}` : targetBase);
  };

  const handleLanguageChange = (event) => {
    const nextLanguage = event.target.value;
    setLanguage(nextLanguage);
    document.documentElement.lang = nextLanguage.toLowerCase();
  };

  const handleLogout = async () => {
    try {
      await logoutApi();
    } catch {
      // Ignore expired token on logout
    }
    clearAuthSession();
    navigate("/login", { replace: true });
  };

  return (
    <header className="dashboard-topbar is-dark">
      <button
        type="button"
        className="dashboard-menu-button"
        onClick={onMenu}
        aria-label="Open navigation"
      >
        <DashboardIcon name="menu" />
      </button>

      <form className="dashboard-search" role="search" onSubmit={handleSearch}>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search projects, BOMs..."
          aria-label="Search projects and BOMs"
        />
      </form>

      <div className="dashboard-topbar-actions">
        <div className="dashboard-popover-wrapper">
          <button
            type="button"
            className="dashboard-dark-action-btn"
            onClick={() => {
              setNotificationsOpen((current) => !current);
              setProfileOpen(false);
            }}
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
          >
            Alerts ({notifications.length})
          </button>

          {notificationsOpen && (
            <div className="dashboard-popover dashboard-notifications-popover">
              <div className="dashboard-popover-heading">
                <strong>Notifications</strong>
                <span>Live</span>
              </div>
              {notifications.length === 0 ? (
                <div className="dashboard-notification-item">
                  <div>
                    <strong>No recent notifications</strong>
                    <p>Workspace activity alerts will appear here.</p>
                  </div>
                </div>
              ) : (
                notifications.map((notification, index) => (
                  <div className="dashboard-notification-item" key={`${notification.title}-${index}`}>
                    <span className="dashboard-notification-dot" />
                    <div>
                      <strong>{notification.title}</strong>
                      <p>{notification.detail}</p>
                    </div>
                    <small>{notification.time}</small>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <label className="dashboard-language-select">
          <select value={language} onChange={handleLanguageChange} aria-label="Language">
            <option value="EN">EN</option>
            <option value="AR">AR</option>
          </select>
          <DashboardIcon name="chevron" size={12} />
        </label>

        <div className="dashboard-popover-wrapper">
          <button
            type="button"
            className="dashboard-profile-button"
            onClick={() => {
              setProfileOpen((current) => !current);
              setNotificationsOpen(false);
            }}
            aria-expanded={profileOpen}
          >
            <span className="dashboard-profile-name">{getUserDisplayName(user)}</span>
            <DashboardIcon name="chevron" size={12} />
          </button>

          {profileOpen && (
            <div className="dashboard-popover dashboard-profile-popover">
              <div className="dashboard-profile-summary">
                <strong>{getUserDisplayName(user)}</strong>
                <span>{user?.email || ""}</span>
                <small>Role: {user?.role || "employee"}</small>
              </div>
              <Link
                to={isEngineerWorkspace ? "/engineer/settings" : "/user-dashboard/settings"}
                onClick={() => setProfileOpen(false)}
              >
                Account Settings
              </Link>
              <button type="button" onClick={handleLogout}>
                <DashboardIcon name="logout" size={17} />
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default Topbar;
