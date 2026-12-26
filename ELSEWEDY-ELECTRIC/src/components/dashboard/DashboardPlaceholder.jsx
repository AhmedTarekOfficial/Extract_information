import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { fetchActivitiesApi } from "../../services/api";
import DashboardIcon from "./DashboardIcons";

function DashboardPlaceholder({ title, description, icon = "overview" }) {
  const { user } = useOutletContext() || {};
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(title === "Recent Activities");

  useEffect(() => {
    if (title !== "Recent Activities") return;
    let cancelled = false;
    fetchActivitiesApi()
      .then((res) => {
        if (!cancelled) setActivities(res.activities || []);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [title]);

  if (title === "Recent Activities") {
    return (
      <div className="dashboard-placeholder-page">
        <div className="dashboard-page-heading">
          <div>
            <p className="dashboard-section-label">WORKSPACE AUDIT</p>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          <Link to="/user-dashboard" className="dashboard-primary-button">
            Back to Overview
          </Link>
        </div>

        <section
          style={{
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: "8px",
            background: "#121620",
            padding: "8px 20px",
          }}
        >
          {loading ? (
            <p style={{ padding: "24px 0", color: "#8b95a7", fontSize: "12.5px" }}>
              Loading activities...
            </p>
          ) : activities.length === 0 ? (
            <p style={{ padding: "28px 0", color: "#8b95a7", fontSize: "12.5px", textAlign: "center" }}>
              No workspace activities recorded yet. Create a project or upload a specification to begin.
            </p>
          ) : (
            activities.map((activity) => (
              <div
                key={activity.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "16px",
                  padding: "13px 0",
                  borderBottom: "1px solid rgba(255,255,255,0.06)",
                }}
              >
                <div>
                  <strong style={{ display: "flex", alignItems: "center", gap: "8px", color: "#f3f4f6", fontSize: "12.5px" }}>
                    <span
                      style={{
                        width: "6px",
                        height: "6px",
                        borderRadius: "50%",
                        background: activity.color || "#60a5fa",
                        display: "inline-block",
                      }}
                    />
                    {activity.title}
                  </strong>
                  <p style={{ marginTop: "3px", color: "#8b95a7", fontSize: "11.5px" }}>
                    {activity.description}
                  </p>
                </div>
                <small style={{ color: "#7c8698", fontSize: "11px", whiteSpace: "nowrap" }}>
                  {activity.time}
                </small>
              </div>
            ))
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="dashboard-placeholder-page">
      <div className="dashboard-page-heading">
        <div>
          <p className="dashboard-section-label">USER WORKSPACE</p>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>

      <section className="dashboard-placeholder-card">
        <span className="dashboard-placeholder-icon">
          <DashboardIcon name={icon} size={30} />
        </span>
        <h2>Start a new transformer project</h2>
        <p>
          Create a project record in the database to upload specifications, track requirements,
          and run AI-assisted analysis.
        </p>
        <div className="dashboard-placeholder-meta">
          <span>Workspace: {user?.email || "Authenticated"}</span>
          <span>Role: {user?.role || "employee"}</span>
        </div>
        <Link to="/user/projects/new" className="dashboard-primary-button">
          New Requests
          <DashboardIcon name="arrowRight" size={17} />
        </Link>
      </section>
    </div>
  );
}

export default DashboardPlaceholder;
