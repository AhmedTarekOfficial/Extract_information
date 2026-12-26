import { useMemo, useRef, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import { updateProjectApi } from "../services/api";
import {
  PROJECT_FILTERS,
  PROJECT_PAGE_SIZE,
  PROJECT_STAT_CARDS,
  PROJECT_TAG_OPTIONS,
  formatBomCost,
  getProjectFilterCounts,
  getProjectStatistics,
  getProjectStatusClass,
  matchesProjectFilter,
} from "../services/projectData";
import "./UserProjects.css";

function getTagLabel(tagValue) {
  return PROJECT_TAG_OPTIONS.find((tag) => tag.value === tagValue)?.label || tagValue;
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function createProjectsCsv(projects) {
  const headers = [
    "Project Number",
    "Project Name",
    "Technical Scope",
    "Client",
    "Standard",
    "Validation (%)",
    "BOM Design Cost",
    "Status",
    "Tags",
    "Last Updated",
  ];

  const rows = projects.map((project) => [
    project.projectNumber,
    project.name,
    project.technicalScope,
    project.client,
    project.standard,
    project.validationPercentage,
    formatBomCost(project),
    project.status,
    (project.tags || []).map(getTagLabel).join("; "),
    project.updatedAt,
  ]);

  return `\uFEFF${[headers, ...rows].map((row) => row.map(escapeCsvCell).join(",")).join("\r\n")}`;
}

function UserProjects() {
  const { projects = [], loadingWorkspace, upsertProject } = useOutletContext() || {};
  const [activeFilter, setActiveFilter] = useState("All");
  const [selectedProjectIds, setSelectedProjectIds] = useState(() => new Set());
  const [bulkTag, setBulkTag] = useState(PROJECT_TAG_OPTIONS[0].value);
  const [applyingTags, setApplyingTags] = useState(false);
  const [notice, setNotice] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const exportMenuRef = useRef(null);

  const searchQuery = searchParams.get("search") || "";
  const filterCounts = useMemo(() => getProjectFilterCounts(projects), [projects]);
  const statistics = useMemo(() => getProjectStatistics(projects), [projects]);

  const filteredProjects = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return projects.filter((project) => {
      const matchesStatus = matchesProjectFilter(project, activeFilter);
      const searchableText = [
        project.projectNumber,
        project.name,
        project.technicalScope,
        project.client,
        project.standard,
        project.status,
        project.statusGroup,
        ...(project.tags || []),
      ]
        .join(" ")
        .toLowerCase();

      return matchesStatus && (!normalizedQuery || searchableText.includes(normalizedQuery));
    });
  }, [activeFilter, projects, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / PROJECT_PAGE_SIZE));
  const pageParameter = Number.parseInt(searchParams.get("page") || "1", 10);
  const requestedPage = Number.isNaN(pageParameter) ? 1 : pageParameter;
  const currentPage = Math.min(Math.max(requestedPage, 1), totalPages);
  const firstVisibleIndex = (currentPage - 1) * PROJECT_PAGE_SIZE;
  const visibleProjects = filteredProjects.slice(firstVisibleIndex, firstVisibleIndex + PROJECT_PAGE_SIZE);
  const firstItemNumber = filteredProjects.length === 0 ? 0 : firstVisibleIndex + 1;
  const lastItemNumber = Math.min(firstVisibleIndex + PROJECT_PAGE_SIZE, filteredProjects.length);
  const pageNumbers = Array.from({ length: totalPages }, (_, index) => index + 1);
  const allVisibleSelected =
    visibleProjects.length > 0 && visibleProjects.every((project) => selectedProjectIds.has(project.id));
  const someVisibleSelected = visibleProjects.some((project) => selectedProjectIds.has(project.id));

  const handleSearchChange = (event) => {
    const nextQuery = event.target.value;
    const nextParams = new URLSearchParams();
    if (nextQuery) nextParams.set("search", nextQuery);
    setSearchParams(nextParams, { replace: true });
    setSelectedProjectIds(new Set());
  };

  const handleFilterChange = (filter) => {
    setActiveFilter(filter);
    setSelectedProjectIds(new Set());
    setSearchParams(
      (currentParams) => {
        const nextParams = new URLSearchParams(currentParams);
        nextParams.delete("page");
        return nextParams;
      },
      { replace: true },
    );
  };

  const handlePageChange = (page) => {
    setSearchParams(
      (currentParams) => {
        const nextParams = new URLSearchParams(currentParams);
        if (page <= 1) nextParams.delete("page");
        else nextParams.set("page", String(page));
        return nextParams;
      },
      { replace: true },
    );
  };

  const handleProjectSelection = (projectId) => {
    setSelectedProjectIds((currentIds) => {
      const nextIds = new Set(currentIds);
      if (nextIds.has(projectId)) nextIds.delete(projectId);
      else nextIds.add(projectId);
      return nextIds;
    });
  };

  const handleVisibleSelection = () => {
    setSelectedProjectIds((currentIds) => {
      const nextIds = new Set(currentIds);
      visibleProjects.forEach((project) => {
        if (allVisibleSelected) nextIds.delete(project.id);
        else nextIds.add(project.id);
      });
      return nextIds;
    });
  };

  const handleApplyBulkTag = async () => {
    if (selectedProjectIds.size === 0 || applyingTags) return;
    setApplyingTags(true);
    const ids = Array.from(selectedProjectIds);
    const tagLabel = getTagLabel(bulkTag);
    try {
      await Promise.all(
        ids.map(async (projectId) => {
          const current = projects.find((p) => p.id === projectId);
          const nextTags = Array.from(new Set([...(current?.tags || []), bulkTag]));
          const res = await updateProjectApi(projectId, { tags: nextTags });
          upsertProject?.(res.project);
        }),
      );
      setSelectedProjectIds(new Set());
      setNotice(`Saved "${tagLabel}" tag to ${ids.length} project${ids.length === 1 ? "" : "s"} in database.`);
    } catch (err) {
      setNotice(err.message || "Failed to update project tags.");
    } finally {
      setApplyingTags(false);
    }
  };

  const handleCsvExport = () => {
    if (filteredProjects.length === 0) {
      setNotice("There are no projects in the current view to export.");
      return;
    }

    const blob = new Blob([createProjectsCsv(filteredProjects)], { type: "text/csv;charset=utf-8;" });
    const downloadUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement("a");
    downloadLink.href = downloadUrl;
    downloadLink.download = `elsewedy-electric-projects-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    exportMenuRef.current?.removeAttribute("open");
    setNotice(`CSV exported for ${filteredProjects.length} project${filteredProjects.length === 1 ? "" : "s"}.`);
  };

  const handlePdfExport = () => {
    if (filteredProjects.length === 0) {
      setNotice("There are no projects in the current view to export.");
      return;
    }

    exportMenuRef.current?.removeAttribute("open");
    window.print();
  };

  const clearFilters = () => {
    setActiveFilter("All");
    setSelectedProjectIds(new Set());
    setSearchParams({}, { replace: true });
  };

  const clearProjectSearch = () => {
    setSelectedProjectIds(new Set());
    setSearchParams({}, { replace: true });
  };

  return (
    <div className="user-projects-page">
      <div className="projects-screen-view">
        <header className="projects-page-header">
          <div className="projects-page-title">
            <h1>My Requests</h1>
            <p>
              Manage, validate, and track transformer engineering lifecycles, electromagnetic core
              simulations, and LME copper BOM hedging.
            </p>
          </div>

          <div className="projects-header-actions">
            <details className="projects-export-menu" ref={exportMenuRef}>
              <summary className="projects-export-summary">
                <span>Export All (.CSV / PDF)</span>
                <DashboardIcon name="chevron" size={12} />
              </summary>
              <div className="projects-export-popover">
                <button type="button" onClick={handleCsvExport}>
                  <DashboardIcon name="document" size={16} />
                  <span>
                    <strong>Download CSV</strong>
                    <small>Current filtered project view</small>
                  </span>
                </button>
                <button type="button" onClick={handlePdfExport}>
                  <DashboardIcon name="download" size={16} />
                  <span>
                    <strong>Print / Save as PDF</strong>
                    <small>Uses the browser print dialog</small>
                  </span>
                </button>
              </div>
            </details>

            <Link to="/user/projects/new" className="projects-new-button">
              + New Requests
            </Link>
          </div>
        </header>

        <section className="projects-stat-grid" aria-label="Project statistics">
          {PROJECT_STAT_CARDS.map((card) => (
            <article className="projects-stat-card" key={card.key}>
              <span className="projects-stat-label">{card.label}</span>
              <div className="projects-stat-value-row">
                <strong>{statistics[card.key]}</strong>
                <span>{card.note}</span>
              </div>
              <div className="projects-stat-trend">
                <span>Live database count</span>
              </div>
            </article>
          ))}
        </section>

        <section className="projects-workspace" aria-label="Projects list">
          <div className="projects-toolbar">
            <div className="projects-tabs" role="tablist" aria-label="Filter projects by status">
              {PROJECT_FILTERS.map((filter) => {
                const isActive = activeFilter === filter;
                const tabId = `project-tab-${filter.toLowerCase().replace(/\s+/g, "-")}`;
                return (
                  <button
                    key={filter}
                    id={tabId}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls="projects-list-panel"
                    className={isActive ? "is-active" : ""}
                    onClick={() => handleFilterChange(filter)}
                  >
                    {filter} ({filterCounts[filter]})
                  </button>
                );
              })}
            </div>

            <div className="projects-toolbar-controls">
              <div className="projects-search">
                <input
                  id="projects-search"
                  type="search"
                  value={searchQuery}
                  onInput={handleSearchChange}
                  placeholder="Filter projects..."
                  aria-label="Filter projects"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="projects-search-clear"
                    onClick={clearProjectSearch}
                    aria-label="Clear project search"
                  >
                    <DashboardIcon name="close" size={13} />
                  </button>
                )}
              </div>

              <label className="projects-bulk-select-wrap">
                <span>Bulk Tagging:</span>
                <select
                  value={bulkTag}
                  onChange={(event) => setBulkTag(event.target.value)}
                  aria-label="Bulk project tag"
                >
                  {PROJECT_TAG_OPTIONS.map((tag) => (
                    <option key={tag.value} value={tag.value}>
                      {tag.label}
                    </option>
                  ))}
                </select>
                <DashboardIcon name="chevron" size={12} />
              </label>

              <button
                type="button"
                className="projects-bulk-apply-btn"
                onClick={handleApplyBulkTag}
                disabled={selectedProjectIds.size === 0 || applyingTags}
              >
                {applyingTags ? "Saving..." : "Apply"}
                {selectedProjectIds.size > 0 && <span>{selectedProjectIds.size}</span>}
              </button>
            </div>
          </div>

          <div
            id="projects-list-panel"
            className="projects-table-wrapper"
            role="tabpanel"
            aria-labelledby={`project-tab-${activeFilter.toLowerCase().replace(/\s+/g, "-")}`}
          >
            <table className="projects-table">
              <thead>
                <tr>
                  <th className="projects-checkbox-column">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      ref={(input) => {
                        if (input) input.indeterminate = someVisibleSelected && !allVisibleSelected;
                      }}
                      onChange={handleVisibleSelection}
                      aria-label="Select all projects on this page"
                    />
                  </th>
                  <th>Project number</th>
                  <th>Technical scope</th>
                  <th>Client</th>
                  <th>Standard</th>
                  <th>Requirements / validation</th>
                  <th>BOM design cost</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleProjects.map((project) => (
                  <tr key={project.id} className={selectedProjectIds.has(project.id) ? "is-selected" : ""}>
                    <td className="projects-checkbox-column">
                      <input
                        type="checkbox"
                        checked={selectedProjectIds.has(project.id)}
                        onChange={() => handleProjectSelection(project.id)}
                        aria-label={`Select ${project.projectNumber}`}
                      />
                    </td>
                    <td className="projects-number-cell">
                      <Link className="projects-project-number" to={`/user/projects/${project.id}`}>
                        {project.projectNumber}
                      </Link>
                    </td>
                    <td className="projects-scope-cell">{project.technicalScope}</td>
                    <td>{project.client}</td>
                    <td className="projects-standard-cell">{project.standard}</td>
                    <td>
                      <span
                        className={`projects-validation${
                          project.validationPercentage < 90 ? " is-review" : ""
                        }`}
                      >
                        <strong>{project.validationPercentage}%</strong> Validated
                      </span>
                    </td>
                    <td className="projects-cost-cell">{formatBomCost(project)}</td>
                    <td>
                      <span
                        className={`projects-status-dot is-${getProjectStatusClass(project.status)}`}
                      >
                        <i aria-hidden="true" />
                        {project.status}
                      </span>
                    </td>
                    <td>
                      <Link
                        className="projects-details-action"
                        to={`/user/projects/${project.id}`}
                        aria-label={`View details for ${project.projectNumber}`}
                        title="View Details"
                      >
                        <DashboardIcon name="eye" size={17} />
                      </Link>
                    </td>
                  </tr>
                ))}

                {filteredProjects.length === 0 && (
                  <tr>
                    <td colSpan="9" className="projects-empty-state">
                      <DashboardIcon name="folder" size={28} />
                      <strong>
                        {loadingWorkspace
                          ? "Loading projects from database..."
                          : projects.length === 0
                            ? "No projects in your workspace yet"
                            : "No projects match this filter"}
                      </strong>
                      <span>
                        {projects.length === 0
                          ? "Create your first transformer project to start tracking specs and requirements."
                          : "Try another search term or clear the selected status filter."}
                      </span>
                      {projects.length === 0 ? (
                        <Link
                          to="/user/projects/new"
                          className="projects-new-button"
                          style={{ marginTop: "14px" }}
                        >
                          + New Requests
                        </Link>
                      ) : (
                        <button type="button" onClick={clearFilters}>
                          Clear filters
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="projects-pagination">
            <p>
              Showing {firstItemNumber} to {lastItemNumber} of {filteredProjects.length} projects
            </p>
            <nav className="projects-page-buttons" aria-label="Project pagination">
              <button
                type="button"
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
              >
                Previous
              </button>
              {pageNumbers.map((page) => (
                <button
                  key={page}
                  type="button"
                  className={currentPage === page ? "is-current" : ""}
                  aria-current={currentPage === page ? "page" : undefined}
                  aria-label={`Page ${page}`}
                  onClick={() => handlePageChange(page)}
                >
                  {page}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
              >
                Next
              </button>
            </nav>
          </div>
        </section>
      </div>

      {notice && (
        <div className="projects-notice" role="status">
          <DashboardIcon name="checkCircle" size={18} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification">
            <DashboardIcon name="close" size={15} />
          </button>
        </div>
      )}

      <section className="projects-print-sheet" aria-hidden="true">
        <h1>My Requests</h1>
        <p>
          Elsewedy Electric transformer engineering projects — {filteredProjects.length} record
          {filteredProjects.length === 1 ? "" : "s"}.
        </p>
        <table>
          <thead>
            <tr>
              <th>Project Number</th>
              <th>Technical Scope</th>
              <th>Client</th>
              <th>Standard</th>
              <th>Validation</th>
              <th>BOM Design Cost</th>
              <th>Status</th>
              <th>Tags</th>
            </tr>
          </thead>
          <tbody>
            {filteredProjects.map((project) => (
              <tr key={project.id}>
                <td>{project.projectNumber}</td>
                <td>{project.technicalScope}</td>
                <td>{project.client}</td>
                <td>{project.standard}</td>
                <td>{project.validationPercentage}%</td>
                <td>{formatBomCost(project)}</td>
                <td>{project.status}</td>
                <td>{(project.tags || []).map(getTagLabel).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export default UserProjects;
