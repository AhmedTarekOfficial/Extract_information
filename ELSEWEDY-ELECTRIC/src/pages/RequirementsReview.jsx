import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import DashboardModal from "../components/dashboard/DashboardModal";
import {
  addRequirementApi,
  fetchProjectApi,
  updateRequirementApi,
} from "../services/api";
import { REQUIREMENT_FILTERS, getRequirementCounts } from "../services/projectData";
import "./RequirementsReview.css";

function escapeCsvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadRequirementsCsv(project, requirements) {
  const headers = ["ID", "Requirement", "Customer Value", "Design Value", "Source", "Status", "Comments"];
  const rows = requirements.map((requirement) => [
    requirement.id,
    requirement.requirement,
    requirement.customerValue,
    requirement.designValue,
    `PDF p.${requirement.sourcePage}`,
    requirement.status,
    (requirement.comments || []).length,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const downloadUrl = URL.createObjectURL(blob);
  const downloadLink = document.createElement("a");
  downloadLink.href = downloadUrl;
  downloadLink.download = `${project.id}-requirements-report.csv`;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
}

function RequirementsReview() {
  const { projectId } = useParams();
  const { projects = [], upsertProject } = useOutletContext() || {};
  const contextProject = projects.find((record) => record.id === projectId);
  const [fetchedProject, setFetchedProject] = useState(null);
  const [loading, setLoading] = useState(!contextProject);

  const project = contextProject || fetchedProject;

  const [searchParams, setSearchParams] = useSearchParams();
  const requestedRequirementId = searchParams.get("requirement");
  const requestedFilter = searchParams.get("filter");
  const [activeFilter, setActiveFilter] = useState(
    REQUIREMENT_FILTERS.includes(requestedFilter) ? requestedFilter : "All",
  );
  const [searchQuery, setSearchQuery] = useState(searchParams.get("search") || "");
  const [selectedRequirementId, setSelectedRequirementId] = useState(requestedRequirementId || "");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [reqDraft, setReqDraft] = useState({
    requirement: "",
    customer_value: "",
    design_value: "",
    source_page: 1,
    status: "Missing",
  });
  const [saving, setSaving] = useState(false);
  const detailsRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetchProjectApi(projectId)
      .then((res) => {
        if (cancelled) return;
        setFetchedProject(res.project);
        upsertProject?.(res.project);
      })
      .catch(() => {
        if (!cancelled) setFetchedProject(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, upsertProject]);

  const counts = useMemo(
    () => getRequirementCounts(project?.requirements || []),
    [project?.requirements],
  );

  const filteredRequirements = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return (project?.requirements || []).filter((requirement) => {
      const matchesFilter = activeFilter === "All" || requirement.status === activeFilter;
      const searchableText = [
        requirement.id,
        requirement.requirement,
        requirement.customerValue,
        requirement.designValue,
        `PDF p.${requirement.sourcePage}`,
        requirement.status,
      ]
        .join(" ")
        .toLowerCase();
      return matchesFilter && (!normalizedQuery || searchableText.includes(normalizedQuery));
    });
  }, [activeFilter, project?.requirements, searchQuery]);

  if (loading && !project) {
    return (
      <div className="requirements-review-page">
        <section className="requirements-not-found">
          <p>Loading requirements from database...</p>
        </section>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="requirements-review-page">
        <section className="requirements-not-found">
          <DashboardIcon name="warning" size={34} />
          <h1>Project not found</h1>
          <p>The requirements for &quot;{projectId}&quot; are not available or unauthorized.</p>
          <Link to="/user/projects" className="projects-new-button" style={{ marginTop: "8px" }}>
            Go to My Requests
          </Link>
        </section>
      </div>
    );
  }

  const selectedRequirement =
    project.requirements.find((r) => r.id === selectedRequirementId) ||
    filteredRequirements[0] ||
    project.requirements[0] ||
    null;

  const sourceDocument = project.documents?.[0]?.name || "Customer specification";

  const selectRequirement = (requirement, scrollToDetails = false) => {
    setSelectedRequirementId(requirement.id);
    setSearchParams(
      (currentParams) => {
        const nextParams = new URLSearchParams(currentParams);
        nextParams.set("requirement", requirement.id);
        return nextParams;
      },
      { replace: true },
    );
    if (scrollToDetails) {
      window.setTimeout(() => {
        detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 40);
    }
  };

  const handleMarkStatus = async (req, nextStatus) => {
    setSaving(true);
    try {
      const res = await updateRequirementApi(project.id, req.id, { status: nextStatus });
      setFetchedProject(res.project);
      upsertProject?.(res.project);
      setNotice(`${req.id} updated to ${nextStatus} in database.`);
    } catch (err) {
      setNotice(err.message || "Failed to update requirement.");
    } finally {
      setSaving(false);
    }
  };

  const handleCommentSubmit = async (event) => {
    event.preventDefault();
    if (!selectedRequirement || !commentDraft.trim()) return;
    setSaving(true);
    try {
      const res = await updateRequirementApi(project.id, selectedRequirement.id, {
        comment: commentDraft.trim(),
      });
      setFetchedProject(res.project);
      upsertProject?.(res.project);
      setCommentDraft("");
      setModal(null);
      setNotice(`Comment saved on ${selectedRequirement.id}.`);
    } catch (err) {
      setNotice(err.message || "Failed to save comment.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddRequirement = async (event) => {
    event.preventDefault();
    if (!reqDraft.requirement.trim() || !reqDraft.customer_value.trim()) return;
    setSaving(true);
    try {
      const res = await addRequirementApi(project.id, {
        ...reqDraft,
        source_page: Number(reqDraft.source_page) || 1,
      });
      setFetchedProject(res.project);
      upsertProject?.(res.project);
      setReqDraft({ requirement: "", customer_value: "", design_value: "", source_page: 1, status: "Missing" });
      setModal(null);
      setNotice("Requirement added to database.");
    } catch (err) {
      setNotice(err.message || "Failed to add requirement.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="requirements-review-page">
      <nav className="requirements-breadcrumb" aria-label="Breadcrumb">
        <Link to="/user/projects" style={{ color: "inherit", textDecoration: "none" }}>
          My Requests
        </Link>
        <span>/</span>
        <Link to={`/user/projects/${project.id}`} style={{ color: "inherit", textDecoration: "none" }}>
          {project.projectNumber}
        </Link>
        <span>/</span>
        <span>Requirements</span>
      </nav>

      <header className="requirements-header">
        <div>
          <h1>Requirements Review</h1>
          <p>
            Tracked against {sourceDocument} for {project.name} ({project.validationPercentage}% validated).
          </p>
        </div>

        <div className="requirements-header-actions">
          <button
            type="button"
            onClick={() => downloadRequirementsCsv(project, filteredRequirements)}
            disabled={filteredRequirements.length === 0}
          >
            Export report
          </button>
          <button
            type="button"
            className="requirements-primary-button"
            onClick={() => setModal({ type: "add" })}
          >
            + Add requirement
          </button>
        </div>
      </header>

      <section className="requirements-card">
        <div className="requirements-toolbar">
          <div className="requirements-filters" role="tablist">
            {REQUIREMENT_FILTERS.map((filter) => (
              <button
                key={filter}
                type="button"
                className={activeFilter === filter ? "is-active" : ""}
                onClick={() => setActiveFilter(filter)}
              >
                {filter} {counts[filter]}
              </button>
            ))}
          </div>

          <div className="requirements-search">
            <DashboardIcon name="search" size={15} />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search requirements..."
              aria-label="Search requirements"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear">
                <DashboardIcon name="close" size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="requirements-table-heading">
          <div className="project-details-section-title">
            <span aria-hidden="true" />
            <h2>Extracted requirements</h2>
          </div>
          <span className="requirements-source-link">Source: {sourceDocument}</span>
        </div>

        <div className="requirements-table-wrapper">
          <table className="requirements-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Requirement</th>
                <th>Customer Value</th>
                <th>Design Value</th>
                <th>Source</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRequirements.map((requirement) => {
                const isSelected = selectedRequirement?.id === requirement.id;
                const isAlert = requirement.status !== "Met";
                return (
                  <tr
                    key={requirement.id}
                    className={isSelected ? "is-selected" : ""}
                    onClick={() => selectRequirement(requirement)}
                  >
                    <td className="requirements-id">{requirement.id}</td>
                    <td className="requirements-name">{requirement.requirement}</td>
                    <td>{requirement.customerValue}</td>
                    <td className={isAlert ? "is-alert" : ""}>{requirement.designValue}</td>
                    <td>PDF p.{requirement.sourcePage}</td>
                    <td>
                      <span className={`requirements-status is-${requirement.status.toLowerCase()}`}>
                        {requirement.status.toUpperCase()}
                      </span>
                    </td>
                    <td>
                      <div className="requirements-row-actions" onClick={(e) => e.stopPropagation()}>
                        <button type="button" onClick={() => selectRequirement(requirement, true)}>
                          View
                        </button>
                        {requirement.status !== "Met" && (
                          <button
                            type="button"
                            className="is-primary"
                            disabled={saving}
                            onClick={() => handleMarkStatus(requirement, "Met")}
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredRequirements.length === 0 && (
                <tr>
                  <td colSpan="7" className="requirements-empty">
                    <DashboardIcon name="document" size={26} />
                    <strong>
                      {project.requirements.length === 0
                        ? "No requirements saved for this project yet"
                        : "No requirements match your search"}
                    </strong>
                    <span>
                      {project.requirements.length === 0
                        ? 'Click "+ Add requirement" above to record project specifications.'
                        : "Try clearing the filter or search query."}
                    </span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedRequirement && (
        <section ref={detailsRef} className="requirements-card requirements-detail-card">
          <div className="requirements-detail-heading">
            <div className="project-details-section-title">
              <span aria-hidden="true" />
              <h2>
                {selectedRequirement.id} · {selectedRequirement.requirement}
              </h2>
            </div>
            <span className={`requirements-status is-${selectedRequirement.status.toLowerCase()}`}>
              {selectedRequirement.status}
            </span>
          </div>

          <div className="requirements-detail-grid">
            <div>
              <span>CUSTOMER REQUIREMENT (PDF P.{selectedRequirement.sourcePage})</span>
              <p>{selectedRequirement.customerValue}</p>
            </div>
            <div>
              <span>DESIGN VALUE</span>
              <p className={selectedRequirement.status !== "Met" ? "is-alert" : ""}>
                {selectedRequirement.designValue || "Not defined"}
              </p>
            </div>
            <div>
              <span>STATUS</span>
              <p>{selectedRequirement.status}</p>
            </div>
          </div>

          <div className="requirements-detail-actions">
            <button type="button" onClick={() => setModal({ type: "comment" })}>
              Add comment
            </button>
            {selectedRequirement.status !== "Met" && (
              <button
                type="button"
                className="is-primary"
                disabled={saving}
                onClick={() => handleMarkStatus(selectedRequirement, "Met")}
              >
                Mark as resolved
              </button>
            )}
            {selectedRequirement.status === "Met" && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleMarkStatus(selectedRequirement, "Issue")}
              >
                Flag as issue
              </button>
            )}
          </div>

          {(selectedRequirement.comments || []).length > 0 && (
            <div className="requirements-comments">
              <h3>Review comments</h3>
              {selectedRequirement.comments.map((c, idx) => (
                <article key={`${c.time}-${idx}`}>
                  <div>
                    <strong>{c.author}</strong>
                    <small>{c.time}</small>
                  </div>
                  <p>{c.text}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {notice && (
        <div className="requirements-notice" role="status">
          <DashboardIcon name="checkCircle" size={18} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">
            <DashboardIcon name="close" size={15} />
          </button>
        </div>
      )}

      <DashboardModal
        open={modal?.type === "comment"}
        title={`Comment on ${selectedRequirement?.id || ""}`}
        onClose={() => setModal(null)}
      >
        <form className="requirements-comment-form" onSubmit={handleCommentSubmit}>
          <label htmlFor="req-comment-text">Engineering Note</label>
          <textarea
            id="req-comment-text"
            rows="4"
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
            placeholder="Add verification notes or design justification..."
            required
          />
          <div>
            <button type="button" onClick={() => setModal(null)}>Cancel</button>
            <button type="submit" className="is-primary" disabled={saving}>
              {saving ? "Saving..." : "Save Comment"}
            </button>
          </div>
        </form>
      </DashboardModal>

      <DashboardModal
        open={modal?.type === "add"}
        title="Add Engineering Requirement"
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleAddRequirement} style={{ display: "grid", gap: "12px" }}>
          <div className="settings-field">
            <label htmlFor="r-name">REQUIREMENT *</label>
            <input
              id="r-name"
              value={reqDraft.requirement}
              onChange={(e) => setReqDraft((d) => ({ ...d, requirement: e.target.value }))}
              placeholder="e.g. Short-circuit withstand"
              required
            />
          </div>
          <div className="settings-field">
            <label htmlFor="r-cv">CUSTOMER VALUE *</label>
            <input
              id="r-cv"
              value={reqDraft.customer_value}
              onChange={(e) => setReqDraft((d) => ({ ...d, customer_value: e.target.value }))}
              placeholder="e.g. 25 kA for 1 s"
              required
            />
          </div>
          <div className="settings-field">
            <label htmlFor="r-dv">DESIGN VALUE</label>
            <input
              id="r-dv"
              value={reqDraft.design_value}
              onChange={(e) => setReqDraft((d) => ({ ...d, design_value: e.target.value }))}
              placeholder="e.g. 25 kA for 1 s"
            />
          </div>
          <div className="settings-form-grid">
            <div className="settings-field">
              <label htmlFor="r-page">SOURCE PAGE</label>
              <input
                id="r-page"
                type="number"
                min="1"
                value={reqDraft.source_page}
                onChange={(e) => setReqDraft((d) => ({ ...d, source_page: e.target.value }))}
              />
            </div>
            <div className="settings-field">
              <label htmlFor="r-status">STATUS</label>
              <select
                id="r-status"
                value={reqDraft.status}
                onChange={(e) => setReqDraft((d) => ({ ...d, status: e.target.value }))}
              >
                <option value="Met">Met</option>
                <option value="Missing">Missing</option>
                <option value="Issue">Issue</option>
              </select>
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "8px" }}>
            <button type="button" onClick={() => setModal(null)}>Cancel</button>
            <button type="submit" className="requirements-primary-button" disabled={saving}>
              {saving ? "Saving..." : "Save Requirement"}
            </button>
          </div>
        </form>
      </DashboardModal>
    </div>
  );
}

export default RequirementsReview;
