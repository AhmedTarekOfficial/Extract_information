import { Fragment, useId, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import Transformer3DStage from "../components/three/Transformer3DStage";
import {
  aiInsights,
  dashboardStats,
  projectStatus,
  recentActivities,
  recentProjects,
} from "../services/dashboardData";
import { getUserFirstName } from "../utils/user";
import "./UserDashboard.css";

function Sparkline({ points, color }) {
  const rawId = useId();
  const gradientId = `spark-${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <svg className="dashboard-sparkline" viewBox="0 0 120 32" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.42" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,32 ${points} 120,32`} fill={`url(#${gradientId})`} stroke="none" />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.16"
      />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StatCard({ stat }) {
  const isPositive = stat.trendDirection === "up";

  return (
    <article className={`dashboard-stat-card is-${stat.color} fly-3d-card`} tabIndex={0}>
      <span className="dashboard-stat-glow" aria-hidden="true" />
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

function getProgressTone(progress) {
  if (progress >= 80) return "high";
  if (progress >= 50) return "mid";
  return "low";
}

const TODAY = new Date();
const GREETING =
  TODAY.getHours() < 12 ? "Good morning" : TODAY.getHours() < 18 ? "Good afternoon" : "Good evening";
const DATE_LABEL = TODAY.toLocaleDateString(undefined, {
  weekday: "long",
  month: "long",
  day: "numeric",
});

function UserDashboard() {
  const { user } = useOutletContext() || {};
  const [projectSearch, setProjectSearch] = useState("");
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState(null);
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
      const matchesStatus = !statusFilter || project.status === statusFilter;
      return matchesSearch && matchesAttention && matchesStatus;
    });

    return [...projects].sort((first, second) => {
      if (sortBy === "oldest") return first.id.localeCompare(second.id);
      if (sortBy === "name") return first.name.localeCompare(second.name);
      return second.id.localeCompare(first.id);
    });
  }, [projectSearch, attentionOnly, statusFilter, sortBy]);

  const totalProjects = projectStatus.reduce((sum, status) => sum + status.count, 0);
  const donutStops = projectStatus
    .map((status, index) => {
      const before = projectStatus
        .slice(0, index)
        .reduce((sum, previous) => sum + previous.count, 0);
      const start = (before / totalProjects) * 100;
      const end = ((before + status.count) / totalProjects) * 100;
      return `${status.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
    })
    .join(", ");

  const toggleStatus = (label) => {
    setStatusFilter((current) => (current === label ? null : label));
  };

  const toggleProject = (projectId) => {
    setExpandedProjectId((current) => (current === projectId ? null : projectId));
  };

  return (
    <div className="dashboard-overview-page">
      <div className="dashboard-page-heading dashboard-overview-heading">
        <div className="dashboard-overview-greeting">
          <span className="dashboard-overview-eyebrow">
            <span className="dashboard-live-dot" aria-hidden="true" />
            Workspace live · {DATE_LABEL}
          </span>
          <h1>
            {GREETING}, <span>{getUserFirstName(user)}</span>
          </h1>
          <p>Here&apos;s a real-time overview of your transformer engineering workspace.</p>
          <div className="dashboard-overview-status-chips">
            <span className="dashboard-status-chip is-cyan">
              <i aria-hidden="true" />12 designs synced
            </span>
            <span className="dashboard-status-chip is-green">
              <i aria-hidden="true" />AI engine online
            </span>
            <span className="dashboard-status-chip is-amber">
              <i aria-hidden="true" />3 items need review
            </span>
          </div>
        </div>
        <div className="dashboard-overview-heading-actions">
          <span className="dashboard-demo-badge">Demo data</span>
          <Link to="/user/ai-assistant" className="dashboard-ghost-button">
            <DashboardIcon name="sparkles" size={16} />
            AI Assistant
          </Link>
          <Link to="/user/projects/new" className="dashboard-primary-button">
            <DashboardIcon name="plus" size={17} />
            Create New Project
          </Link>
        </div>
      </div>

      <section className="dashboard-3d-studio-card fly-3d-card" aria-label="Interactive 3D Transformer Digital Twin">
        <div className="dashboard-3d-studio-copy">
          <div className="dashboard-3d-studio-topline">
            <span className="dashboard-3d-studio-eyebrow">LIVE 3D DIGITAL TWIN</span>
            <span className="dashboard-3d-studio-live">
              <i aria-hidden="true" />
              Rendering
            </span>
          </div>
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
          <div className="dashboard-3d-studio-actions">
            <Link to="/user/projects" className="dashboard-3d-link">
              Open Digital Twin
              <DashboardIcon name="arrowRight" size={14} />
            </Link>
            <Link to="/user/ai-assistant" className="dashboard-3d-link is-muted">
              Run AI Inspection
            </Link>
          </div>
        </div>
        <Transformer3DStage variant="dashboard" />
      </section>

      <section className="dashboard-stats-grid" aria-label="Workspace statistics">
        {dashboardStats.map((stat) => (
          <StatCard key={stat.label} stat={stat} />
        ))}
      </section>

      <section className="dashboard-insights-band" aria-label="AI copilot insights">
        <div className="dashboard-insights-intro">
          <span className="dashboard-insights-orb" aria-hidden="true">
            <DashboardIcon name="sparkles" size={22} />
          </span>
          <div>
            <span className="dashboard-insights-eyebrow">AI COPILOT</span>
            <h2>Three moves to de-risk this week</h2>
            <p>Prioritised from live specs, BOM matches and copper pricing.</p>
          </div>
        </div>
        <div className="dashboard-insights-grid">
          {aiInsights.map((insight) => (
            <Link
              key={insight.title}
              to={insight.to}
              className={`dashboard-insight-card tone-${insight.tone}`}
            >
              <span className="dashboard-insight-tag">{insight.tag}</span>
              <strong>{insight.title}</strong>
              <p>{insight.detail}</p>
              <span className="dashboard-insight-cta">
                Open
                <DashboardIcon name="arrowRight" size={13} />
              </span>
            </Link>
          ))}
        </div>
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
              style={{ background: `conic-gradient(${donutStops})` }}
              role="img"
              aria-label={`${totalProjects} total projects split across ${projectStatus.length} statuses`}
            >
              <div className="dashboard-status-donut-center">
                <strong>{totalProjects}</strong>
                <span>TOTAL PROJECTS</span>
              </div>
            </div>

            <div className="dashboard-status-legend">
              {projectStatus.map((status) => (
                <button
                  type="button"
                  className={`dashboard-status-legend-item${statusFilter === status.label ? " is-active" : ""}`}
                  key={status.label}
                  onClick={() => toggleStatus(status.label)}
                  aria-pressed={statusFilter === status.label}
                >
                  <span className="dashboard-status-legend-label">
                    <i style={{ background: status.color, boxShadow: `0 0 10px ${status.color}` }} />
                    {status.label} <strong>{status.count}</strong>
                  </span>
                  <span className="dashboard-status-legend-bar" aria-hidden="true">
                    <span style={{ width: status.capacity, background: status.color }} />
                  </span>
                  <small>Capacity {status.capacity}</small>
                </button>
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
                <span
                  className="dashboard-activity-icon"
                  style={{ color: activity.color, borderColor: `${activity.color}55` }}
                >
                  <DashboardIcon name={activity.icon} size={15} />
                </span>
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
          <div className="dashboard-projects-title">
            <h2 id="recent-projects-title">Recent Projects</h2>
            <small className="dashboard-results-count">
              {filteredProjects.length} of {recentProjects.length} shown
            </small>
          </div>
          <div className="dashboard-project-controls">
            <label className="dashboard-project-search">
              <DashboardIcon name="search" size={15} />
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
              Needs attention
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

        {statusFilter && (
          <div className="dashboard-active-filter">
            <span>
              Filtering by <strong>{statusFilter}</strong>
            </span>
            <button type="button" onClick={() => setStatusFilter(null)}>
              <DashboardIcon name="close" size={13} />
              Clear
            </button>
          </div>
        )}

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
                  <tr
                    className={`dashboard-project-row${expandedProjectId === project.id ? " is-expanded" : ""}`}
                    onClick={() => toggleProject(project.id)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        toggleProject(project.id);
                      }
                    }}
                    tabIndex={0}
                  >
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
                          <span
                            className={`is-${getProgressTone(project.progress)}`}
                            style={{ width: `${project.progress}%` }}
                          />
                        </div>
                        <small>{project.progress}%</small>
                      </div>
                    </td>
                    <td>
                      <span className={`dashboard-status-badge is-${getStatusClass(project.status)}`}>
                        <i aria-hidden="true" />
                        {project.status}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="dashboard-project-action"
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleProject(project.id);
                        }}
                        aria-label={`View ${project.name}`}
                        aria-expanded={expandedProjectId === project.id}
                      >
                        <DashboardIcon name={expandedProjectId === project.id ? "chevron" : "eye"} size={17} />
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
                          <Link to={`/user/projects/${project.id}`} className="dashboard-project-detail-link">
                            Open workspace
                            <DashboardIcon name="arrowRight" size={13} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {filteredProjects.length === 0 && (
                <tr>
                  <td colSpan="8" className="dashboard-empty-table">
                    <DashboardIcon name="search" size={22} />
                    <span>No demo projects match the current filters.</span>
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
