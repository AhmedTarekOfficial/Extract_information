import { Fragment, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import StatusDonut3D from "../components/dashboard/StatusDonut3D";
import { formatCurrencyAmount } from "../services/projectData";
import { getUserFirstName } from "../utils/user";
import "./UserDashboard.css";

function Sparkline({ points, color }) {
  return (
    <svg className="dashboard-sparkline" viewBox="0 0 120 32" preserveAspectRatio="none" aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StatCard({ stat }) {
  return (
    <article className="dashboard-stat-card">
      <span className="dashboard-stat-label">{stat.label}</span>
      <strong className="dashboard-stat-value">{stat.value}</strong>
      <div className="dashboard-stat-trend">
        <span className={`is-${stat.trendTone}`}>{stat.note}</span>
      </div>
      <Sparkline points={stat.points} color={`var(--dashboard-spark-${stat.color})`} />
    </article>
  );
}

function getStatusClass(status) {
  return String(status || "in-progress")
    .toLowerCase()
    .replace(/\s+/g, "-");
}

const DEFAULT_STATUS_BREAKDOWN = [
  { label: "In Progress", count: 0, capacity: "0%", color: "#60a5fa" },
  { label: "Completed", count: 0, capacity: "0%", color: "#4ade80" },
  { label: "Under Review", count: 0, capacity: "0%", color: "#eab308" },
  { label: "On Hold", count: 0, capacity: "0%", color: "#9ca3af" },
];

function UserDashboard() {
  const { user, overview, loadingWorkspace } = useOutletContext() || {};
  const [projectSearch, setProjectSearch] = useState("");
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [sortBy, setSortBy] = useState("newest");
  const [expandedProjectId, setExpandedProjectId] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState(null);

  const stats = useMemo(
    () =>
      overview?.stats || {
        total: 0,
        inProgress: 0,
        pendingReviews: 0,
        completed: 0,
        onHold: 0,
        estimatedCostEgp: 0,
      },
    [overview?.stats],
  );

  const projectStatus = overview?.projectStatus || DEFAULT_STATUS_BREAKDOWN;
  const recentActivities = overview?.recentActivities || [];

  const kpiCards = useMemo(
    () => [
      {
        label: "Total projects",
        value: String(stats.total).padStart(2, "0"),
        note: stats.total === 1 ? "1 active record" : `${stats.total} records in DB`,
        trendTone: "positive",
        color: "green",
        points: stats.total > 0 ? "0,26 24,24 48,22 72,18 96,13 120,7" : "0,22 120,22",
      },
      {
        label: "In progress",
        value: String(stats.inProgress).padStart(2, "0"),
        note: "active builds",
        trendTone: "positive",
        color: "green",
        points: stats.inProgress > 0 ? "0,26 24,25 48,22 72,17 96,12 120,8" : "0,22 120,22",
      },
      {
        label: "Pending reviews",
        value: String(stats.pendingReviews).padStart(2, "0"),
        note: "approval queue",
        trendTone: stats.pendingReviews > 0 ? "amber" : "positive",
        color: stats.pendingReviews > 0 ? "amber" : "green",
        points: stats.pendingReviews > 0 ? "0,10 24,13 48,16 72,18 96,20 120,23" : "0,22 120,22",
      },
      {
        label: "Est. cost",
        value: formatCurrencyAmount(stats.estimatedCostEgp, "EGP"),
        note: "total budget",
        trendTone: "amber",
        color: "amber",
        points: stats.estimatedCostEgp > 0 ? "0,25 24,23 48,21 72,16 96,13 120,7" : "0,22 120,22",
      },
    ],
    [stats],
  );

  const totalProjects = stats.total;

  const filteredProjects = useMemo(() => {
    const recentProjects = overview?.recentProjects || [];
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
  }, [overview?.recentProjects, projectSearch, attentionOnly, sortBy]);

  return (
    <div className="dashboard-overview-page">
      <div className="dashboard-page-heading dashboard-overview-heading">
        <div>
          <h1>Good morning, {getUserFirstName(user)}</h1>
          <p>Here&apos;s an overview of your transformer engineering workspace.</p>
        </div>
        <div className="dashboard-overview-heading-actions">
          <Link to="/user/projects/new" className="dashboard-primary-button">
            + New Requests
          </Link>
        </div>
      </div>

      <section className="dashboard-stats-grid" aria-label="Workspace statistics">
        {kpiCards.map((stat) => (
          <StatCard key={stat.label} stat={stat} />
        ))}
      </section>

      <div className="dashboard-overview-middle-grid">
        <section className="dashboard-panel dashboard-status-panel" aria-labelledby="project-status-title">
          <div className="dashboard-panel-heading">
            <h2 id="project-status-title">Projects Status Overview</h2>
            <Link to="/user/projects">View Details</Link>
          </div>

          <div className="dashboard-status-content">
            <div className="dashboard-status-visual">
              {totalProjects > 0 ? (
                <StatusDonut3D
                  data={projectStatus.filter((item) => item.count > 0)}
                  selectedStatus={selectedStatus}
                  onSelectStatus={setSelectedStatus}
                />
              ) : (
                <div
                  style={{
                    width: "260px",
                    height: "190px",
                    display: "grid",
                    placeItems: "center",
                    color: "#6b7688",
                    fontSize: "12px",
                    textAlign: "center",
                  }}
                >
                  {loadingWorkspace ? "Loading chart..." : "No projects yet"}
                </div>
              )}
              <div className="dashboard-status-summary">
                <strong>{totalProjects}</strong>
                <span>Total projects</span>
                <small>
                  {totalProjects > 0
                    ? "Drag to rotate, select a status to lift it"
                    : "Create your first project to populate status distribution"}
                </small>
              </div>
            </div>

            <div className="dashboard-status-legend">
              {projectStatus.map((status) => {
                const isSelected = selectedStatus === status.label;
                return (
                  <button
                    type="button"
                    className={`dashboard-status-legend-item${isSelected ? " is-selected" : ""}`}
                    key={status.label}
                    onClick={() =>
                      setSelectedStatus((current) => (current === status.label ? null : status.label))
                    }
                    aria-pressed={isSelected}
                  >
                    <span className="dashboard-status-legend-label">
                      <i style={{ background: status.color }} />
                      {status.label} <strong>{status.count}</strong>
                    </span>
                    <small>Capacity {status.capacity}</small>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="dashboard-panel dashboard-activities-panel" aria-labelledby="recent-activities-title">
          <div className="dashboard-panel-heading">
            <h2 id="recent-activities-title">Recent Activities</h2>
            <Link to="/user-dashboard/activities">View All</Link>
          </div>

          <div className="dashboard-activity-list">
            {recentActivities.length === 0 ? (
              <p style={{ padding: "26px 0", color: "#7c8698", fontSize: "12px", textAlign: "center" }}>
                {loadingWorkspace
                  ? "Loading activities..."
                  : "No activities recorded yet."}
              </p>
            ) : (
              recentActivities.map((activity) => (
                <article className="dashboard-activity-item" key={activity.id || activity.title}>
                  <div className="dashboard-activity-copy">
                    <h3>
                      <span className="dashboard-activity-dot" style={{ background: activity.color }} />
                      <span>{activity.title}</span>
                    </h3>
                    <p>{activity.description}</p>
                  </div>
                  <time>{activity.time}</time>
                </article>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="dashboard-panel dashboard-projects-panel" aria-labelledby="recent-projects-title">
        <div className="dashboard-panel-heading dashboard-projects-heading">
          <h2 id="recent-projects-title">Recent Projects</h2>
          <div className="dashboard-project-controls">
            <label className="dashboard-project-search">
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
              Filter
            </button>
            <label className="dashboard-sort-select">
              <select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort projects">
                <option value="newest">Sort by: Newest</option>
                <option value="oldest">Sort by: Oldest</option>
                <option value="name">Sort by: Name</option>
              </select>
              <DashboardIcon name="chevron" size={12} />
            </label>
          </div>
        </div>

        <div className="dashboard-table-wrapper">
          <table className="dashboard-projects-table">
            <thead>
              <tr>
                <th>Project ID</th>
                <th>Project name</th>
                <th>Customer</th>
                <th>Transformer type</th>
                <th>Current stage</th>
                <th>Progress</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProjects.map((project) => (
                <Fragment key={project.id}>
                  <tr>
                    <td className="dashboard-project-id">
                      <Link to={`/user/projects/${project.id}`}>{project.id}</Link>
                    </td>
                    <td className="dashboard-project-name">{project.name}</td>
                    <td>{project.customer}</td>
                    <td>{project.type}</td>
                    <td className="dashboard-stage-cell">{project.stage}</td>
                    <td>
                      <div className="dashboard-progress-cell">
                        <div className="dashboard-progress-track">
                          <span style={{ width: `${project.progress}%` }} />
                        </div>
                        <small>{project.progress}%</small>
                      </div>
                    </td>
                    <td>
                      <span className={`dashboard-status-dot-label is-${getStatusClass(project.status)}`}>
                        <i aria-hidden="true" />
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
                    {loadingWorkspace
                      ? "Loading projects from database..."
                      : "No requests in the database yet. Click + New Requests to add one."}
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
