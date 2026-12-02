import { useMemo, useRef, useState } from "react";
import { useOutletContext, useParams, useSearchParams } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import DashboardModal from "../components/dashboard/DashboardModal";
import {
  REQUIREMENT_FILTERS,
  applyRequirementUpdates,
  getRequirementCounts,
} from "../services/projectData";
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
    requirement.comments.length,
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
  const { projects, updateProject, user } = useOutletContext() || {};
  const project = projects?.find((record) => record.id === projectId);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedRequirementId = searchParams.get("requirement");
  const requestedFilter = searchParams.get("filter");
  const [activeFilter, setActiveFilter] = useState(
    REQUIREMENT_FILTERS.includes(requestedFilter) ? requestedFilter : "All",
  );
  const [searchQuery, setSearchQuery] = useState(searchParams.get("search") || "");
  const [selectedRequirementId, setSelectedRequirementId] = useState(
    () =>
      requestedRequirementId ||
      project?.requirements.find((requirement) => requirement.status === "Issue")?.id ||
      project?.requirements[0]?.id ||
      "",
  );
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [isChecking, setIsChecking] = useState(false);
  const detailsRef = useRef(null);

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

  if (!project) {
    return (
      <div className="requirements-review-page">
        <section className="requirements-not-found">
          <DashboardIcon name="warning" size={34} />
          <h1>Project not found</h1>
          <p>The requirements for "{projectId}" are not available in the current demo workspace.</p>
          <span>Use My Projects in the sidebar to choose an existing record.</span>
        </section>
      </div>
    );
  }

  const selectedRequirement =
    project.requirements.find((requirement) => requirement.id === selectedRequirementId) ||
    filteredRequirements[0] ||
    project.requirements[0];
  const sourceDocument = project.documents[0]?.name || "Customer specification";

  const updateRequirements = (nextRequirements, message) => {
    updateProject(project.id, (currentProject) =>
      applyRequirementUpdates(currentProject, nextRequirements),
    );
    setNotice(message);
  };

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
      window.setTimeout(() => detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
    }
  };

  const handleResolve = (requirement) => {
    const nextRequirements = project.requirements.map((record) =>
      record.id === requirement.id
        ? {
            ...record,
            status: "Met",
            designValue: record.customerValue,
            suggestedAction: "Resolved in the frontend demo. The design value now matches the customer requirement.",
            lastCheckedAt: new Date().toISOString(),
          }
        : record,
    );
    updateRequirements(nextRequirements, `${requirement.id} marked as resolved. Project counts and statistics updated.`);
  };

  const handleRecheckDesign = (targetRequirement = null) => {
    if (isChecking) return;
    setIsChecking(true);
    setNotice("Re-checking design values against customer requirements...");

    window.setTimeout(() => {
      const targets = targetRequirement
        ? targetRequirement.status === "Issue"
          ? [targetRequirement]
          : []
        : project.requirements.filter((requirement) => requirement.status === "Issue");

      if (targets.length === 0) {
        setIsChecking(false);
        setNotice(
          targetRequirement?.status === "Missing"
            ? `${targetRequirement.id} is still missing a design value. Resolve it after the design document is updated.`
            : "No open design issues were found. All issue requirements are already met.",
        );
        return;
      }

      const targetIds = new Set(targets.map((requirement) => requirement.id));
      const nextRequirements = project.requirements.map((requirement) =>
        targetIds.has(requirement.id)
          ? {
              ...requirement,
              status: "Met",
              designValue: requirement.customerValue,
              suggestedAction: "Design re-check completed. The updated value meets the customer requirement.",
              lastCheckedAt: new Date().toISOString(),
            }
          : requirement,
      );
      updateRequirements(
        nextRequirements,
        `Design re-check completed for ${targets.length} requirement${targets.length === 1 ? "" : "s"}.`,
      );
      setIsChecking(false);
    }, 950);
  };

  const handleAddComment = (event) => {
    event.preventDefault();
    const text = commentDraft.trim();
    if (!text || !selectedRequirement) return;

    const comment = {
      id: `comment-${Date.now()}`,
      author: user?.name || "Demo Engineer",
      text,
      createdAt: new Date().toISOString(),
    };
    const nextRequirements = project.requirements.map((requirement) =>
      requirement.id === selectedRequirement.id
        ? { ...requirement, comments: [...requirement.comments, comment] }
        : requirement,
    );
    updateRequirements(nextRequirements, `Comment added to ${selectedRequirement.id}.`);
    setCommentDraft("");
    setModal(null);
  };

  const handleExport = () => {
    downloadRequirementsCsv(project, project.requirements);
    setNotice(`Requirements report exported for ${project.requirements.length} records.`);
  };

  const renderActions = (requirement) => (
    <div className="requirements-row-actions">
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          selectRequirement(requirement, true);
        }}
      >
        View
      </button>
      {requirement.status !== "Met" && (
        <>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setModal({ type: "pdf", requirement });
            }}
          >
            Open PDF
          </button>
          <button
            type="button"
            className="is-primary"
            onClick={(event) => {
              event.stopPropagation();
              handleResolve(requirement);
            }}
          >
            Resolve
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="requirements-review-page">
      <div className="requirements-breadcrumb">
        <span>My Projects</span>
        <span>/</span>
        <span>{project.projectNumber}</span>
        <span>/</span>
        <span>Requirements</span>
      </div>

      <header className="requirements-header">
        <div>
          <h1>Requirements Review</h1>
          <p>Extracted from {sourceDocument} and checked against the approved design.</p>
        </div>
        <div className="requirements-header-actions">
          <button type="button" className="requirements-secondary-button" onClick={handleExport}>
            Export report
          </button>
          <button
            type="button"
            className="requirements-primary-button"
            onClick={() => handleRecheckDesign()}
            disabled={isChecking}
          >
            <DashboardIcon name="refresh" size={16} />
            {isChecking ? "Checking..." : "Re-check design"}
          </button>
        </div>
      </header>

      <section className="requirements-card" aria-labelledby="extracted-requirements-title">
        <div className="requirements-toolbar">
          <div className="requirements-filters" role="tablist" aria-label="Filter requirements by status">
            {REQUIREMENT_FILTERS.map((filter) => (
              <button
                key={filter}
                type="button"
                role="tab"
                aria-selected={activeFilter === filter}
                className={activeFilter === filter ? "is-active" : ""}
                onClick={() => setActiveFilter(filter)}
              >
                {filter} {counts[filter]}
              </button>
            ))}
          </div>

          <div className="requirements-search">
            <DashboardIcon name="search" size={16} />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onInput={(event) => setSearchQuery(event.target.value)}
              placeholder="Search requirements..."
              aria-label="Search requirements"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear requirement search">
                <DashboardIcon name="close" size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="requirements-table-heading">
          <div className="project-details-section-title">
            <span aria-hidden="true" />
            <h2 id="extracted-requirements-title">Extracted requirements</h2>
          </div>
          <button type="button" className="requirements-source-link" onClick={() => setModal({ type: "pdf", requirement: selectedRequirement })}>
            Source: {sourceDocument}
          </button>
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
              {filteredRequirements.map((requirement) => (
                <tr
                  key={requirement.id}
                  className={selectedRequirement?.id === requirement.id ? "is-selected" : ""}
                  onClick={() => selectRequirement(requirement)}
                >
                  <td className="requirements-id">{requirement.id}</td>
                  <td className="requirements-name">{requirement.requirement}</td>
                  <td>{requirement.customerValue}</td>
                  <td className={requirement.status === "Met" ? "" : "is-alert"}>{requirement.designValue}</td>
                  <td>PDF p.{requirement.sourcePage}</td>
                  <td>
                    <span className={`requirements-status is-${requirement.status.toLowerCase()}`}>
                      {requirement.status.toUpperCase()}
                    </span>
                  </td>
                  <td>{renderActions(requirement)}</td>
                </tr>
              ))}
              {filteredRequirements.length === 0 && (
                <tr>
                  <td colSpan="7" className="requirements-empty">
                    <DashboardIcon name="search" size={26} />
                    <strong>No requirements match this view</strong>
                    <span>Try another search term or choose a different status filter.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveFilter("All");
                        setSearchQuery("");
                      }}
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedRequirement && (
        <section
          ref={detailsRef}
          className="requirements-card requirements-detail-card"
          aria-labelledby="selected-requirement-title"
        >
          <div className="requirements-detail-heading">
            <div className="project-details-section-title">
              <span aria-hidden="true" />
              <h2 id="selected-requirement-title">
                {selectedRequirement.id} · {selectedRequirement.requirement}
              </h2>
            </div>
            <span className={`requirements-status is-${selectedRequirement.status.toLowerCase()}`}>
              {selectedRequirement.status.toUpperCase()}
            </span>
          </div>

          <div className="requirements-detail-grid">
            <div>
              <span>CUSTOMER REQUIREMENT (PDF P.{selectedRequirement.sourcePage})</span>
              <p>{selectedRequirement.customerRequirement}</p>
            </div>
            <div>
              <span>DESIGN VALUE</span>
              <p className={selectedRequirement.status === "Met" ? "" : "is-alert"}>
                {selectedRequirement.designValue}
                {selectedRequirement.status === "Issue" && " — exceeds the limit by 3 dB."}
              </p>
            </div>
            <div>
              <span>SUGGESTED ACTION</span>
              <p>{selectedRequirement.suggestedAction}</p>
            </div>
          </div>

          <div className="requirements-detail-actions">
            <button type="button" onClick={() => setModal({ type: "pdf", requirement: selectedRequirement })}>
              Open PDF page {selectedRequirement.sourcePage}
            </button>
            <button
              type="button"
              onClick={() => {
                setCommentDraft("");
                setModal({ type: "comment", requirement: selectedRequirement });
              }}
            >
              Add comment
            </button>
            {selectedRequirement.status !== "Met" ? (
              <button type="button" className="is-primary" onClick={() => handleResolve(selectedRequirement)}>
                Mark as resolved
              </button>
            ) : (
              <button type="button" className="is-primary" onClick={() => handleRecheckDesign(selectedRequirement)} disabled={isChecking}>
                Re-check Design
              </button>
            )}
          </div>

          {selectedRequirement.comments.length > 0 && (
            <div className="requirements-comments">
              <h3>Comments</h3>
              {selectedRequirement.comments.map((comment) => (
                <article key={comment.id}>
                  <div><strong>{comment.author}</strong><small>{new Date(comment.createdAt).toLocaleString()}</small></div>
                  <p>{comment.text}</p>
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
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification">
            <DashboardIcon name="close" size={15} />
          </button>
        </div>
      )}

      {modal?.type === "pdf" && modal.requirement && (
        <DashboardModal title={`${modal.requirement.id} · Source PDF`} onClose={() => setModal(null)} wide>
          <div className="requirements-pdf-meta">
            <span>{sourceDocument}</span>
            <span>Page {modal.requirement.sourcePage}</span>
            <span>Customer specification</span>
          </div>
          <div className="requirements-pdf-preview">
            <div className="requirements-pdf-page">
              <small>CUSTOMER TECHNICAL SPECIFICATION</small>
              <h3>{modal.requirement.requirement}</h3>
              <p>{project.client} · {project.specifications.type} · {project.powerRating}</p>
              <hr />
              <strong>{modal.requirement.id}</strong>
              <blockquote>{modal.requirement.customerRequirement}</blockquote>
              <p>Customer value: {modal.requirement.customerValue}</p>
              <p>Design value: {modal.requirement.designValue}</p>
            </div>
          </div>
        </DashboardModal>
      )}

      {modal?.type === "comment" && (
        <DashboardModal title={`Add comment · ${modal.requirement?.id}`} onClose={() => setModal(null)}>
          <form className="requirements-comment-form" onSubmit={handleAddComment}>
            <label htmlFor="requirement-comment">Comment</label>
            <textarea
              id="requirement-comment"
              value={commentDraft}
              onChange={(event) => setCommentDraft(event.target.value)}
              placeholder="Add a review note or requested change..."
              rows="5"
              autoFocus
            />
            <div>
              <button type="button" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="is-primary" disabled={!commentDraft.trim()}>Add comment</button>
            </div>
          </form>
        </DashboardModal>
      )}
    </div>
  );
}

export default RequirementsReview;
