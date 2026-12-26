import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import {
  PROJECT_FILTERS,
  getProjectFilterCounts,
  getProjectStatistics,
  getProjectStatusClass,
  matchesProjectFilter,
} from "../services/projectData";

function EngineerRequests() {
  const { projects = [], loadingWorkspace } = useOutletContext() || {};
  const [searchParams] = useSearchParams();
  const urlSearch = searchParams.get("search") || "";
  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState(urlSearch);

  useEffect(() => {
    setSearch(urlSearch);
  }, [urlSearch]);

  const stats = useMemo(() => getProjectStatistics(projects), [projects]);
  const counts = useMemo(() => getProjectFilterCounts(projects), [projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (!matchesProjectFilter(p, statusFilter)) return false;
      if (!q) return true;
      return [
        p.projectNumber,
        p.name,
        p.client,
        p.technicalScope,
        p.transformerType,
        p.voltage,
        p.powerRating,
        p.status,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [projects, statusFilter, search]);

  return (
    <div className="eng-requests-page">
      <header className="eng-page-header">
        <div>
          <span className="eng-page-eyebrow">ENGINEER WORKBENCH</span>
          <h1>Client Requests Queue</h1>
          <p>
            Review incoming client transformer requests, refine Technical Briefs with the AI
            Engineering Agent, and inspect expected Bill of Materials (BOM).
          </p>
        </div>
      </header>

      <section className="eng-kpi-grid" aria-label="Engineering queue metrics">
        <article className="eng-card-3d is-interactive eng-kpi-card">
          <span>Total Client Requests</span>
          <div className="eng-kpi-value-row">
            <strong>{stats.total}</strong>
            <small>In SQLite DB</small>
          </div>
        </article>

        <article className="eng-card-3d is-interactive eng-kpi-card">
          <span>Pending Engineering Review</span>
          <div className="eng-kpi-value-row">
            <strong>{stats.underReview}</strong>
            <small>Needs Sign-Off</small>
          </div>
        </article>

        <article className="eng-card-3d is-interactive eng-kpi-card">
          <span>In Active Design</span>
          <div className="eng-kpi-value-row">
            <strong>{stats.inProgress}</strong>
            <small>In Progress</small>
          </div>
        </article>

        <article className="eng-card-3d is-interactive eng-kpi-card">
          <span>Approved / Completed</span>
          <div className="eng-kpi-value-row">
            <strong>{stats.completed}</strong>
            <small>Ready for Mfg</small>
          </div>
        </article>
      </section>

      <section className="eng-card-3d eng-queue-panel" aria-label="Incoming client requests">
        <div className="eng-toolbar">
          <div className="eng-filter-row" role="tablist" aria-label="Filter requests by status">
            {PROJECT_FILTERS.map((filter) => (
              <button
                key={filter}
                type="button"
                className={`eng-filter-pill${statusFilter === filter ? " is-active" : ""}`}
                onClick={() => setStatusFilter(filter)}
              >
                {filter} ({counts[filter] ?? 0})
              </button>
            ))}
          </div>

          <input
            type="search"
            className="eng-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ID, client, rating, voltage..."
            aria-label="Search client requests"
          />
        </div>

        <div className="eng-table-wrap">
          <table className="eng-table">
            <thead>
              <tr>
                <th>Request ID</th>
                <th>Client</th>
                <th>Request &amp; Scope</th>
                <th>Preliminary Specs</th>
                <th>Files</th>
                <th>Status</th>
                <th>Workspace</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((project) => (
                <tr key={project.id}>
                  <td>
                    <Link to={`/engineer/requests/${project.id}`} className="eng-code-link">
                      {project.projectNumber}
                    </Link>
                  </td>
                  <td>{project.client}</td>
                  <td className="eng-scope-cell">
                    <strong>{project.name}</strong>
                    <span>{project.description || project.technicalScope}</span>
                  </td>
                  <td>
                    <div className="eng-spec-tags">
                      <span className="eng-spec-tag">{project.powerRating || "Pending"}</span>
                      <span className="eng-spec-tag">{project.voltage || "Pending"}</span>
                      <span className="eng-spec-tag">{project.transformerType || "Pending"}</span>
                    </div>
                  </td>
                  <td>{project.documents?.length || 0}</td>
                  <td>
                    <span
                      className={`projects-status-badge is-${getProjectStatusClass(project.status)}`}
                    >
                      <i aria-hidden="true" />
                      {project.status}
                    </span>
                  </td>
                  <td>
                    <Link to={`/engineer/requests/${project.id}`} className="eng-open-btn">
                      <DashboardIcon name="eye" size={14} />
                      <span>Open Brief</span>
                    </Link>
                  </td>
                </tr>
              ))}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan="7" style={{ textAlign: "center", padding: "34px", color: "#8b95a7" }}>
                    {loadingWorkspace
                      ? "Loading client requests from SQLite..."
                      : "No client requests match your current filter."}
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

export default EngineerRequests;
