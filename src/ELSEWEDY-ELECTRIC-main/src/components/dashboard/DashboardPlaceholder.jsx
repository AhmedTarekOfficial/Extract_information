import { Link, useOutletContext } from "react-router-dom";
import DashboardIcon from "./DashboardIcons";

function DashboardPlaceholder({ title, description, icon = "overview" }) {
  const { user } = useOutletContext() || {};

  return (
    <div className="dashboard-placeholder-page">
      <div className="dashboard-page-heading">
        <div>
          <p className="dashboard-section-label">USER WORKSPACE</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <span className="dashboard-demo-badge">Demo data</span>
      </div>

      <section className="dashboard-placeholder-card">
        <span className="dashboard-placeholder-icon">
          <DashboardIcon name={icon} size={30} />
        </span>
        <h2>This area is ready for future implementation</h2>
        <p>
          The navigation and protected layout are working. Detailed {title.toLowerCase()}{" "}
          functionality can be connected when the backend is available.
        </p>
        <div className="dashboard-placeholder-meta">
          <span>Workspace: {user?.email || "Demo user"}</span>
          <span>Role: user</span>
        </div>
        <Link to="/user-dashboard" className="dashboard-primary-button">
          Back to Overview
          <DashboardIcon name="arrowRight" size={17} />
        </Link>
      </section>
    </div>
  );
}

export default DashboardPlaceholder;
