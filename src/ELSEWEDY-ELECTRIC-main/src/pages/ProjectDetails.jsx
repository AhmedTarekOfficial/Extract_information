import { useRef, useState } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import DashboardModal from "../components/dashboard/DashboardModal";
import {
  formatEstimatedCost,
  getProjectOpenIssues,
  getProjectStatusClass,
  getProjectWorkspaceStatistics,
} from "../services/projectData";
import "./ProjectDetails.css";

function escapeCsvCell(value) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function formatFileSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function downloadTextFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const downloadUrl = URL.createObjectURL(blob);
  const downloadLink = document.createElement("a");
  downloadLink.href = downloadUrl;
  downloadLink.download = filename;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
}

function ProjectDetails() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { projects, updateProject } = useOutletContext() || {};
  const project = projects?.find((record) => record.id === projectId);
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const fileInputRef = useRef(null);

  if (!project) {
    return (
      <div className="project-details-page">
        <section className="project-details-not-found">
          <DashboardIcon name="warning" size={34} />
          <h1>Project not found</h1>
          <p>The project "{projectId}" is not available in the current demo workspace.</p>
          <span>Use My Projects in the sidebar to choose an existing record.</span>
        </section>
      </div>
    );
  }

  const statistics = getProjectWorkspaceStatistics(project);
  const openIssues = getProjectOpenIssues(project);
  const stages = [
    {
      number: 1,
      label: "Customer PDF",
      detail: project.documents.some((document) => document.status === "parsed") ? "Parsed" : "Processing",
      tone: "complete",
      display: "check",
      action: () => document.getElementById("source-documents")?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      number: 2,
      label: "Requirements",
      detail: `${statistics.Met} / ${statistics.All} met`,
      tone: statistics.openIssues > 0 ? "attention" : "complete",
      display: statistics.openIssues > 0 ? "warning" : "check",
      action: () => navigate(`/user/projects/${project.id}/requirements`),
    },
    {
      number: 3,
      label: "Design",
      detail: project.designValidated ? "Validated" : "Needs review",
      tone: project.designValidated ? "complete" : "attention",
      display: project.designValidated ? "check" : "warning",
      action: () => setModal({ type: "design" }),
    },
    {
      number: 4,
      label: "BOM",
      detail: `${statistics.bomItems} items`,
      tone: "complete",
      display: "check",
      action: () => setModal({ type: "bom" }),
    },
    {
      number: 5,
      label: "Supplier matching",
      detail: `${statistics.supplierReviewCount} need review`,
      tone: "review",
      display: "number",
      action: () => setModal({ type: "issues" }),
    },
    {
      number: 6,
      label: "Cost forecast",
      detail: statistics.supplierReviewCount > 0 ? "Waiting for matching" : "Ready",
      tone: "neutral",
      display: "number",
      action: () => setModal({ type: "cost" }),
    },
  ];

  const handleExportReport = () => {
    const headers = [
      "Project Number",
      "Project Name",
      "Customer",
      "Transformer",
      "Power Rating",
      "Voltage",
      "Status",
      "Requirements Total",
      "Requirements Met",
      "Requirements Missing",
      "Requirement Issues",
      "Open Issues",
      "BOM Items",
      "Estimated Cost",
    ];
    const summary = [
      project.projectNumber,
      project.name,
      project.client,
      project.specifications.type,
      project.powerRating,
      project.specifications.voltage,
      project.status,
      statistics.All,
      statistics.Met,
      statistics.Missing,
      statistics.Issue,
      statistics.openIssues,
      statistics.bomItems,
      formatEstimatedCost(project),
    ];
    const requirementRows = project.requirements.map((requirement) => [
      requirement.id,
      requirement.requirement,
      requirement.customerValue,
      requirement.designValue,
      `PDF p.${requirement.sourcePage}`,
      requirement.status,
    ]);
    const csv = [headers, summary, [], ["Requirement ID", "Requirement", "Customer Value", "Design Value", "Source", "Status"], ...requirementRows]
      .map((row) => row.map(escapeCsvCell).join(","))
      .join("\r\n");

    downloadTextFile(`${project.id}-project-report.csv`, `\uFEFF${csv}`, "text/csv;charset=utf-8;");
    setNotice("Project report exported as CSV.");
  };

  const handleReRunAnalysis = () => {
    if (isAnalyzing) return;
    setIsAnalyzing(true);
    setNotice("Re-running document parsing and design checks...");

    window.setTimeout(() => {
      const analysisTime = new Date().toISOString();
      updateProject(project.id, (currentProject) => ({
        ...currentProject,
        analysisRunAt: analysisTime,
        updatedAt: analysisTime,
        documents: currentProject.documents.map((document) =>
          document.status === "failed"
            ? { ...document, status: "parsed", progress: 100, detail: "OCR retry completed · pages 3–5 parsed" }
            : document,
        ),
      }));
      setIsAnalyzing(false);
      setNotice("Analysis complete. Document statuses and project statistics are up to date.");
    }, 1100);
  };

  const handleFileUpload = (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    const oversizedFile = files.find((file) => file.size > 20 * 1024 * 1024);
    if (oversizedFile) {
      setNotice(`${oversizedFile.name} is larger than 20 MB and was not added.`);
      event.target.value = "";
      return;
    }

    files.forEach((file, index) => {
      const documentId = `${project.id}-upload-${Date.now()}-${index}`;
      const extension = file.name.split(".").pop()?.toUpperCase() || "FILE";
      const newDocument = {
        id: documentId,
        name: file.name,
        detail: `${formatFileSize(file.size)} · Queued for parsing`,
        status: "queued",
        progress: 0,
        type: extension,
      };

      updateProject(project.id, (currentProject) => ({
        ...currentProject,
        documents: [...currentProject.documents, newDocument],
      }));

      window.setTimeout(() => {
        updateProject(project.id, (currentProject) => ({
          ...currentProject,
          documents: currentProject.documents.map((document) =>
            document.id === documentId
              ? {
                  ...document,
                  status: "parsed",
                  progress: 100,
                  detail: `${formatFileSize(file.size)} · Parsed successfully`,
                }
              : document,
          ),
        }));
      }, 900 + index * 250);
    });

    event.target.value = "";
    setNotice(`${files.length} file${files.length === 1 ? "" : "s"} added to the parsing queue.`);
  };

  const handleRetryDocument = (documentId) => {
    updateProject(project.id, (currentProject) => ({
      ...currentProject,
      documents: currentProject.documents.map((document) =>
        document.id === documentId
          ? { ...document, status: "processing", progress: 18, detail: "Retrying OCR..." }
          : document,
      ),
    }));

    window.setTimeout(() => {
      updateProject(project.id, (currentProject) => ({
        ...currentProject,
        documents: currentProject.documents.map((document) =>
          document.id === documentId
            ? { ...document, status: "parsed", progress: 100, detail: "Retry completed · OCR confidence 95%" }
            : document,
        ),
      }));
      setNotice("Document retry completed successfully.");
    }, 900);
  };

  const handleOpenIssue = (issue) => {
    if (issue.kind === "requirement") {
      navigate(`/user/projects/${project.id}/requirements?requirement=${issue.requirementId}`);
      return;
    }
    setModal({ type: "review", item: issue });
  };

  const renderDocumentStatus = (document) => {
    if (document.status === "parsed") {
      return <span className="project-document-status is-parsed">PARSED</span>;
    }
    if (document.status === "processing") {
      return (
        <div className="project-document-progress" aria-label={`Parsing ${document.progress}%`}>
          <span><i style={{ width: `${document.progress}%` }} /></span>
          <small>{document.progress}%</small>
        </div>
      );
    }
    if (document.status === "low-confidence") {
      return <span className="project-document-status is-low-confidence">LOW CONFIDENCE</span>;
    }
    if (document.status === "failed") {
      return (
        <button type="button" className="project-document-retry" onClick={() => handleRetryDocument(document.id)}>
          Retry
        </button>
      );
    }
    return <span className="project-document-status is-queued">QUEUED</span>;
  };

  return (
    <div className="project-details-page">
      <div className="project-details-breadcrumb">
        <span>My Projects</span>
        <span>/</span>
        <span>{project.projectNumber}</span>
      </div>

      <header className="project-details-title-row">
        <div className="project-details-title-copy">
          <div className="project-details-name-row">
            <h1>{project.name}</h1>
            <span className={`projects-status-badge is-${getProjectStatusClass(project.status)}`}>
              {project.status.toUpperCase()}
            </span>
          </div>
          <p>
            {project.client} · {project.specifications.type} · {project.powerRating} ·{" "}
            {project.specifications.voltage} · Created {project.createdAgo}
          </p>
        </div>
        <div className="project-details-actions">
          <button type="button" className="project-details-secondary-button" onClick={handleExportReport}>
            Export report
          </button>
          <button
            type="button"
            className="project-details-primary-button"
            onClick={handleReRunAnalysis}
            disabled={isAnalyzing}
          >
            <DashboardIcon name="refresh" size={16} />
            {isAnalyzing ? "Re-running..." : "Re-run analysis"}
          </button>
        </div>
      </header>

      <section className="project-details-card project-pipeline-card" aria-labelledby="project-pipeline-title">
        <div className="project-details-card-heading">
          <div className="project-details-section-title">
            <span aria-hidden="true" />
            <h2 id="project-pipeline-title">Project pipeline</h2>
          </div>
          <button type="button" className="project-details-text-button" onClick={() => setModal({ type: "timeline" })}>
            Open full timeline <DashboardIcon name="arrowRight" size={14} />
          </button>
        </div>

        <div className="project-pipeline">
          {stages.map((stage) => (
            <button
              key={stage.number}
              type="button"
              className={`project-pipeline-stage is-${stage.tone}`}
              onClick={stage.action}
            >
              <span className="project-pipeline-marker">
                {stage.display === "check" && <DashboardIcon name="check" size={18} />}
                {stage.display === "warning" && <DashboardIcon name="warning" size={17} />}
                {stage.display === "number" && stage.number}
              </span>
              <strong>{stage.label}</strong>
              <small className={stage.tone === "attention" || stage.tone === "review" ? "is-alert" : ""}>
                {stage.detail}
              </small>
            </button>
          ))}
        </div>
      </section>

      <section className="project-details-stat-grid" aria-label="Project statistics">
        <button type="button" className="project-details-stat-card" onClick={() => navigate(`/user/projects/${project.id}/requirements`)}>
          <span>REQUIREMENTS</span>
          <strong>{statistics.All}</strong>
          <small className={statistics.openIssues > 0 ? "is-amber" : "is-green"}>{statistics.openIssues} open issues</small>
        </button>
        <button type="button" className="project-details-stat-card" onClick={() => setModal({ type: "bom" })}>
          <span>BOM ITEMS</span>
          <strong>{statistics.bomItems}</strong>
          <small className="is-green">{statistics.bomAutoMatch}% auto-matched</small>
        </button>
        <button type="button" className="project-details-stat-card" onClick={() => setModal({ type: "issues" })}>
          <span>MANUAL REVIEW</span>
          <strong>{String(statistics.manualReview).padStart(2, "0")}</strong>
          <small className="is-amber">needs your action</small>
        </button>
        <button type="button" className="project-details-stat-card" onClick={() => setModal({ type: "cost" })}>
          <span>EST. COST (BASE)</span>
          <strong>{formatEstimatedCost(project)}</strong>
          <small className="is-blue">{project.copperImpact}</small>
        </button>
      </section>

      <div className="project-details-bottom-grid">
        <section
          id="source-documents"
          className="project-details-card project-source-card"
          aria-labelledby="source-documents-title"
        >
          <div className="project-details-card-heading">
            <div className="project-details-section-title">
              <span aria-hidden="true" />
              <h2 id="source-documents-title">Source documents &amp; parsing</h2>
            </div>
            <button type="button" className="project-details-text-button" onClick={() => fileInputRef.current?.click()}>
              Upload files <span aria-hidden="true">+</span>
            </button>
            <input
              ref={fileInputRef}
              className="project-details-file-input"
              type="file"
              multiple
              accept=".pdf,.dwg,.xlsx,.xls,.csv,.png,.jpg,.jpeg"
              onChange={handleFileUpload}
              aria-label="Upload source documents"
            />
          </div>

          <div className="project-document-list">
            {project.documents.map((document) => (
              <div className="project-document-row" key={document.id}>
                <span className="project-document-icon"><DashboardIcon name="document" size={19} /></span>
                <div className="project-document-copy">
                  <button type="button" onClick={() => setModal({ type: "pdf", document })}>
                    {document.name}
                  </button>
                  <small>{document.detail}</small>
                </div>
                {renderDocumentStatus(document)}
              </div>
            ))}
          </div>
        </section>

        <section className="project-details-card project-issues-card" aria-labelledby="open-issues-title">
          <div className="project-details-card-heading">
            <div className="project-details-section-title">
              <span aria-hidden="true" />
              <h2 id="open-issues-title">Open issues</h2>
            </div>
            <button type="button" className="project-details-text-button" onClick={() => setModal({ type: "issues" })}>
              View all <DashboardIcon name="arrowRight" size={14} />
            </button>
          </div>

          <div className="project-issue-list">
            {openIssues.map((issue) => (
              <button type="button" className="project-issue-row" key={issue.id} onClick={() => handleOpenIssue(issue)}>
                <span className={`project-issue-badge is-${issue.status.toLowerCase()}`}>{issue.status.toUpperCase()}</span>
                <span className="project-issue-copy">
                  <strong>{issue.title}</strong>
                  <small>{issue.detail}</small>
                </span>
                <DashboardIcon name="arrowRight" size={14} />
              </button>
            ))}
            {openIssues.length === 0 && (
              <div className="project-details-empty">
                <DashboardIcon name="checkCircle" size={24} />
                <strong>No open requirement issues</strong>
                <span>All extracted requirements are currently met.</span>
              </div>
            )}
          </div>
        </section>
      </div>

      {notice && (
        <div className="project-details-notice" role="status">
          <DashboardIcon name="checkCircle" size={18} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification">
            <DashboardIcon name="close" size={15} />
          </button>
        </div>
      )}

      {modal?.type === "timeline" && (
        <DashboardModal title="Project timeline" onClose={() => setModal(null)} wide>
          <div className="project-modal-timeline">
            {stages.map((stage) => (
              <button type="button" key={stage.number} onClick={() => { setModal(null); stage.action(); }}>
                <span className={`project-pipeline-marker is-${stage.tone}`}>
                  {stage.display === "check" && <DashboardIcon name="check" size={17} />}
                  {stage.display === "warning" && <DashboardIcon name="warning" size={16} />}
                  {stage.display === "number" && stage.number}
                </span>
                <span><strong>{stage.label}</strong><small>{stage.detail}</small></span>
                <DashboardIcon name="arrowRight" size={15} />
              </button>
            ))}
          </div>
        </DashboardModal>
      )}

      {modal?.type === "pdf" && (
        <DashboardModal title={modal.document?.name || project.documents[0]?.name || "Source document"} onClose={() => setModal(null)} wide>
          <div className="project-pdf-meta">
            <span>PDF preview</span>
            <span>Page {modal.requirement?.sourcePage || 1}</span>
            <span>Frontend demo document</span>
          </div>
          <div className="project-pdf-preview">
            <div className="project-pdf-page">
              <small>CUSTOMER TECHNICAL SPECIFICATION</small>
              <h3>{project.name}</h3>
              <p>{project.client} · {project.specifications.type} · {project.powerRating}</p>
              <hr />
              {modal.requirement ? (
                <>
                  <strong>{modal.requirement.id} · {modal.requirement.requirement}</strong>
                  <blockquote>{modal.requirement.customerRequirement}</blockquote>
                  <p>Customer value: {modal.requirement.customerValue}</p>
                  <p>Design value: {modal.requirement.designValue}</p>
                </>
              ) : (
                <>
                  <strong>Document extraction summary</strong>
                  <p>{modal.document?.detail || project.documents[0]?.detail}</p>
                  <p>This preview represents the parsed source content. No external PDF service is connected.</p>
                </>
              )}
            </div>
          </div>
        </DashboardModal>
      )}

      {modal?.type === "issues" && (
        <DashboardModal title="Open issues" onClose={() => setModal(null)} wide>
          <div className="project-modal-issue-list">
            {openIssues.map((issue) => (
              <button type="button" key={issue.id} onClick={() => { setModal(null); handleOpenIssue(issue); }}>
                <span className={`project-issue-badge is-${issue.status.toLowerCase()}`}>{issue.status.toUpperCase()}</span>
                <span><strong>{issue.title}</strong><small>{issue.detail}</small></span>
                <DashboardIcon name="arrowRight" size={15} />
              </button>
            ))}
            {openIssues.length === 0 && <p className="project-modal-empty">There are no open issues for this project.</p>}
          </div>
        </DashboardModal>
      )}

      {modal?.type === "design" && (
        <DashboardModal title="Design validation" onClose={() => setModal(null)}>
          <div className="project-modal-status"><DashboardIcon name="checkCircle" size={22} /><strong>Design validated</strong></div>
          <dl className="project-modal-definition-list">
            <div><dt>Transformer</dt><dd>{project.specifications.type}</dd></div>
            <div><dt>Power rating</dt><dd>{project.powerRating}</dd></div>
            <div><dt>Voltage</dt><dd>{project.specifications.voltage}</dd></div>
            <div><dt>Cooling</dt><dd>{project.specifications.cooling}</dd></div>
            <div><dt>Requirements met</dt><dd>{statistics.Met} / {statistics.All}</dd></div>
          </dl>
          <p className="project-modal-note">Design checks use the shared frontend requirement records for this project.</p>
        </DashboardModal>
      )}

      {modal?.type === "bom" && (
        <DashboardModal title="BOM matching" onClose={() => setModal(null)}>
          <div className="project-modal-metrics">
            <div><span>BOM ITEMS</span><strong>{statistics.bomItems}</strong></div>
            <div><span>AUTO-MATCHED</span><strong>{statistics.bomAutoMatch}%</strong></div>
            <div><span>SUPPLIER REVIEW</span><strong>{statistics.supplierReviewCount}</strong></div>
          </div>
          <p className="project-modal-note">BOM matching is demo data. Supplier candidates can be reviewed without a backend connection.</p>
        </DashboardModal>
      )}

      {modal?.type === "cost" && (
        <DashboardModal title="Cost forecast" onClose={() => setModal(null)}>
          <div className="project-modal-cost"><span>EST. COST (BASE)</span><strong>{formatEstimatedCost(project)}</strong></div>
          <dl className="project-modal-definition-list">
            <div><dt>Copper scenario</dt><dd>{project.copperImpact}</dd></div>
            <div><dt>Supplier matching</dt><dd>{statistics.supplierReviewCount} items need review</dd></div>
            <div><dt>BOM items</dt><dd>{statistics.bomItems}</dd></div>
          </dl>
          <p className="project-modal-note">Forecast values are local demo estimates and are not connected to live market pricing.</p>
        </DashboardModal>
      )}

      {modal?.type === "review" && (
        <DashboardModal title="Supplier matching review" onClose={() => setModal(null)}>
          <div className="project-modal-status is-review"><DashboardIcon name="warning" size={22} /><strong>{modal.item?.title}</strong></div>
          <p className="project-modal-note">{modal.item?.detail}</p>
          <div className="project-supplier-candidates">
            <div><span>Candidate A</span><strong>78% match</strong><small>Technical ratings aligned</small></div>
            <div><span>Candidate B</span><strong>74% match</strong><small>Commercial review required</small></div>
          </div>
        </DashboardModal>
      )}
    </div>
  );
}

export default ProjectDetails;
