import { Fragment, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import Transformer3DStage from "../components/three/Transformer3DStage";
import {
  dashboardStats,
  projectStatus,
  recentActivities,
  recentProjects,
} from "../services/dashboardData";
import { getUserFirstName } from "../utils/user";
import "./UserDashboard.css";

function Sparkline({ points, color }) {
  return (
    <svg className="dashboard-sparkline" viewBox="0 0 120 32" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StatCard({ stat }) {
  const isPositive = stat.trendDirection === "up";

  return (
    <article className="dashboard-stat-card">
      <div className="dashboard-stat-top">
        <span className={`dashboard-stat-icon is-${stat.color}`}>
          <DashboardIcon name={stat.icon} size={18} />
        </span>
        <span className="dashboard-stat-label">{stat.label}</span>
      </div>
      <strong className="dashboard-stat-value">{stat.value}</strong>
      <div className="dashboard-stat-trend">
        <span className={isPositive ? "is-positive" : "is-negative"}>
          <DashboardIcon name={isPositive ? "arrowUp" : "arrowDown"} size={12} />
          {stat.trend}
        </span>
        <small>{stat.note}</small>
      </div>
      <Sparkline points={stat.points} color={`var(--dashboard-spark-${stat.color})`} />
    </article>
  );
}

function getStageClass(stage) {
  return stage.toLowerCase().replace(/\s+/g, "-");
}

function getStatusClass(status) {
  return status.toLowerCase().replace(/\s+/g, "-");
}

function UserDashboard() {
  const { user } = useOutletContext() || {};
  const [projectSearch, setProjectSearch] = useState("");
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [sortBy, setSortBy] = useState("newest");
  const [expandedProjectId, setExpandedProjectId] = useState(null);

  const filteredProjects = useMemo(() => {
    const query = projectSearch.trim().toLowerCase();
    const projects = recentProjects.filter((project) => {
      const matchesSearch =
        !query ||
        [project.id, project.name, project.customer, project.type, project.stage, project.status]
          .join(" ")
          .toLowerCase()
          .includes(query);
      const matchesAttention =
        !attentionOnly || ["Under Review", "On Hold"].includes(project.status);
      return matchesSearch && matchesAttention;
    });

    return [...projects].sort((first, second) => {
      if (sortBy === "oldest") return first.id.localeCompare(second.id);
      if (sortBy === "name") return first.name.localeCompare(second.name);
      return second.id.localeCompare(first.id);
    });
  }, [projectSearch, attentionOnly, sortBy]);

  return (
    <div className="dashboard-overview-page">
      <div className="dashboard-page-heading dashboard-overview-heading">
        <div>
          <h1>Good morning, {getUserFirstName(user)}</h1>
          <p>Here&apos;s an overview of your transformer engineering workspace.</p>
        </div>
        <div className="dashboard-overview-heading-actions">
          <span className="dashboard-demo-badge">Demo data</span>
          <Link to="/user/projects/new" className="dashboard-primary-button">
            <DashboardIcon name="plus" size={17} />
            Create New Project
          </Link>
        </div>
      </div>

      <section className="dashboard-3d-studio-card fly-3d-card" aria-label="Interactive 3D Transformer Digital Twin">
        <div className="dashboard-3d-studio-copy">
          <span className="dashboard-3d-studio-eyebrow">LIVE 3D DIGITAL TWIN</span>
          <h2>Interactive Transformer Inspection Studio</h2>
          <p>
            Drag to rotate 360°, explode the assembly to inspect copper windings and
            silicon-steel core geometry, or toggle X-Ray mode for real-time spatial review.
          </p>
          <div className="dashboard-3d-mini-metrics">
            <div className="dashboard-3d-mini-metric">
              <small>ACTIVE DESIGNS</small>
              <strong>12 Units</strong>
            </div>
            <div className="dashboard-3d-mini-metric">
              <small>AVG EFFICIENCY</small>
              <strong>99.4%</strong>
            </div>
            <div className="dashboard-3d-mini-metric">
              <small>COMPLIANCE</small>
              <strong>IEC 60076</strong>
            </div>
          </div>
        </div>
        <Transformer3DStage variant="dashboard" />
      </section>

      <section className="dashboard-stats-grid" aria-label="Workspace statistics">
        {dashboardStats.map((stat) => (
          <StatCard key={stat.label} stat={stat} />
        ))}
      </section>

      <div className="dashboard-overview-middle-grid">
        <section className="dashboard-panel dashboard-status-panel" aria-labelledby="project-status-title">
          <div className="dashboard-panel-heading">
            <h2 id="project-status-title">Projects Status Overview</h2>
            <Link to="/user/projects">
              View Details
              <DashboardIcon name="arrowRight" size={14} />
            </Link>
          </div>

          <div className="dashboard-status-content">
            <div
              className="dashboard-status-donut"
              style={{
                background:
                  "conic-gradient(#3b82f6 0 42%, #10b981 42% 67%, #60a5fa 67% 92%, #ef4444 92% 100%)",
              }}
              role="img"
              aria-label="12 total projects: 5 in progress, 3 completed, 3 under review, 1 on hold"
            >
              <div className="dashboard-status-donut-center">
                <strong>12</strong>
                <span>TOTAL PROJECTS</span>
              </div>
            </div>

            <div className="dashboard-status-legend">
              {projectStatus.map((status) => (
                <div className="dashboard-status-legend-item" key={status.label}>
                  <span className="dashboard-status-legend-label">
                    <i style={{ background: status.color }} />
                    {status.label} <strong>{status.count}</strong>
                  </span>
                  <small>Capacity {status.capacity}</small>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="dashboard-panel dashboard-activities-panel" aria-labelledby="recent-activities-title">
          <div className="dashboard-panel-heading">
            <h2 id="recent-activities-title">Recent Activities</h2>
            <Link to="/user-dashboard/activities">
              View All
              <DashboardIcon name="arrowRight" size={14} />
            </Link>
          </div>

          <div className="dashboard-activity-list">
            {recentActivities.map((activity) => (
              <article className="dashboard-activity-item" key={activity.title}>
                <span className="dashboard-activity-dot" style={{ background: activity.color }} />
                <div className="dashboard-activity-copy">
                  <h3>{activity.title}</h3>
                  <p>{activity.description}</p>
                </div>
                <time>{activity.time}</time>
              </article>
            ))}
          </div>
        </section>
      </div>

      <section className="dashboard-panel dashboard-projects-panel" aria-labelledby="recent-projects-title">
        <div className="dashboard-panel-heading dashboard-projects-heading">
          <h2 id="recent-projects-title">Recent Projects</h2>
          <div className="dashboard-project-controls">
            <label className="dashboard-project-search">
              <DashboardIcon name="filter" size={15} />
              <input
                type="search"
                value={projectSearch}
                onChange={(event) => setProjectSearch(event.target.value)}
                placeholder="Filter by name, type..."
                aria-label="Filter recent projects"
              />
            </label>
            <button
              type="button"
              className={`dashboard-filter-button${attentionOnly ? " is-active" : ""}`}
              onClick={() => setAttentionOnly((current) => !current)}
              aria-pressed={attentionOnly}
            >
              <DashboardIcon name="filter" size={15} />
              Filter
            </button>
            <label className="dashboard-sort-select">
              <DashboardIcon name="sort" size={15} />
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort projects">
                <option value="newest">Sort by: Newest</option>
                <option value="oldest">Sort by: Oldest</option>
                <option value="name">Sort by: Name</option>
              </select>
              <DashboardIcon name="chevron" size={13} />
            </label>
          </div>
        </div>

        <div className="dashboard-table-wrapper">
          <table className="dashboard-projects-table">
            <thead>
              <tr>
                <th>PROJECT ID</th>
                <th>PROJECT NAME</th>
                <th>CUSTOMER</th>
                <th>TRANSFORMER TYPE</th>
                <th>CURRENT STAGE</th>
                <th>PROGRESS</th>
                <th>STATUS</th>
                <th>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {filteredProjects.map((project) => (
                <Fragment key={project.id}>
                  <tr>
                    <td className="dashboard-project-id">{project.id}</td>
                    <td className="dashboard-project-name">{project.name}</td>
                    <td>{project.customer}</td>
                    <td>{project.type}</td>
                    <td>
                      <span className={`dashboard-stage-badge is-${getStageClass(project.stage)}`}>
                        {project.stage}
                      </span>
                    </td>
                    <td>
                      <div className="dashboard-progress-cell">
                        <div className="dashboard-progress-track">
                          <span style={{ width: `${project.progress}%` }} />
                        </div>
                        <small>{project.progress}%</small>
                      </div>
                    </td>
                    <td>
                      <span className={`dashboard-status-badge is-${getStatusClass(project.status)}`}>
                        {project.status}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="dashboard-project-action"
                        onClick={() =>
                          setExpandedProjectId((current) => (current === project.id ? null : project.id))
                        }
                        aria-label={`View ${project.name}`}
                        aria-expanded={expandedProjectId === project.id}
                      >
                        <DashboardIcon name="eye" size={17} />
                      </button>
                    </td>
                  </tr>
                  {expandedProjectId === project.id && (
                    <tr className="dashboard-project-detail-row">
                      <td colSpan="8">
                        <div className="dashboard-project-detail">
                          <strong>{project.name}</strong>
                          <span>Project ID: {project.id}</span>
                          <span>Customer: {project.customer}</span>
                          <span>Transformer: {project.type}</span>
                          <span>Stage: {project.stage}</span>
                          <span>Progress: {project.progress}%</span>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {filteredProjects.length === 0 && (
                <tr>
                  <td colSpan="8" className="dashboard-empty-table">
                    No demo projects match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default UserDashboard;
