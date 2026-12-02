import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { dashboardNotifications } from "../../services/dashboardData";
import { clearDemoSession } from "../../services/demoAuth";
import { getUserDisplayName, getUserInitials } from "../../utils/user";
import DashboardIcon from "./DashboardIcons";

function Topbar({ user, onMenu }) {
  const navigate = useNavigate();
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
    navigate(query ? `/user/projects?search=${encodeURIComponent(query)}` : "/user/projects");
  };

  const handleLanguageChange = (event) => {
    const nextLanguage = event.target.value;
    setLanguage(nextLanguage);
    document.documentElement.lang = nextLanguage.toLowerCase();
  };

  const handleLogout = () => {
    clearDemoSession();
    navigate("/login");
  };

  return (
    <header className="dashboard-topbar">
      <button
        type="button"
        className="dashboard-menu-button"
        onClick={onMenu}
        aria-label="Open navigation"
      >
        <DashboardIcon name="menu" />
      </button>

      <form className="dashboard-search" role="search" onSubmit={handleSearch}>
        <DashboardIcon name="search" size={19} />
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
            className="dashboard-icon-button dashboard-notification-button"
            onClick={() => {
              setNotificationsOpen((current) => !current);
              setProfileOpen(false);
            }}
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
          >
            <DashboardIcon name="bell" size={21} />
            <span className="dashboard-notification-count">3</span>
          </button>

          {notificationsOpen && (
            <div className="dashboard-popover dashboard-notifications-popover">
              <div className="dashboard-popover-heading">
                <strong>Notifications</strong>
                <span>Demo</span>
              </div>
              {dashboardNotifications.map((notification) => (
                <div className="dashboard-notification-item" key={notification.title}>
                  <span className="dashboard-notification-dot" />
                  <div>
                    <strong>{notification.title}</strong>
                    <p>{notification.detail}</p>
                  </div>
                  <small>{notification.time}</small>
                </div>
              ))}
            </div>
          )}
        </div>

        <label className="dashboard-language-select">
          <DashboardIcon name="globe" size={18} />
          <select value={language} onChange={handleLanguageChange} aria-label="Language">
            <option value="EN">EN</option>
            <option value="AR">AR</option>
          </select>
          <DashboardIcon name="chevron" size={14} />
        </label>

        <span className="dashboard-topbar-divider" />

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
            <span className="dashboard-avatar">{getUserInitials(user)}</span>
            <span className="dashboard-profile-name">{getUserDisplayName(user)}</span>
            <DashboardIcon name="chevron" size={15} />
          </button>

          {profileOpen && (
            <div className="dashboard-popover dashboard-profile-popover">
              <div className="dashboard-profile-summary">
                <strong>{getUserDisplayName(user)}</strong>
                <span>{user?.email || "Demo user account"}</span>
                <small>Role: user</small>
              </div>
              <Link to="/user-dashboard/settings" onClick={() => setProfileOpen(false)}>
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
