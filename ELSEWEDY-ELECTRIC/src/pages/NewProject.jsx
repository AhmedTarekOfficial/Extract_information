import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import { createProjectApi, uploadProjectDocumentApi } from "../services/api";
import { getUserDisplayName } from "../utils/user";
import "./UserProjects.css";
import "./ProjectPages.css";

const MAX_REQUEST_CHARS = 5000;
const ACCEPTED_TYPES =
  "image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.dwg,.dxf";

const QUICK_PROMPTS = [
  "I'm opening a new factory and need a transformer for our production machines...",
  "We need to upgrade our existing substation transformer for 25% load expansion...",
  "أنا بفتح مصنع جديد ومحتاج محول كهرباء يناسب الماكينات والمكان...",
];

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExt(name = "") {
  const parts = name.split(".");
  return parts.length > 1 ? parts[parts.length - 1].toUpperCase().slice(0, 5) : "FILE";
}

function deriveRequestTitle(text) {
  const firstLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) || "New Transformer Request";
  const cleaned = firstLine.replace(/\s+/g, " ");
  if (cleaned.length <= 64) return cleaned;
  return `${cleaned.slice(0, 61).trim()}...`;
}

function NewProject() {
  const navigate = useNavigate();
  const { user, upsertProject } = useOutletContext() || {};

  const [requestText, setRequestText] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusLabel, setStatusLabel] = useState("");

  const fileInputRef = useRef(null);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      attachmentsRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  const addFiles = (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    setAttachments((prev) => {
      const existingKeys = new Set(prev.map((p) => `${p.file.name}-${p.file.size}`));
      const next = [...prev];

      incoming.forEach((file) => {
        const key = `${file.name}-${file.size}`;
        if (existingKeys.has(key)) return;
        existingKeys.add(key);
        const isImage = Boolean(file.type && file.type.startsWith("image/"));
        next.push({
          id: `${key}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          isImage,
          previewUrl: isImage ? URL.createObjectURL(file) : null,
        });
      });

      return next;
    });
    if (error) setError("");
  };

  const removeAttachment = (id) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleFileChange = (event) => {
    addFiles(event.target.files);
    event.target.value = "";
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    addFiles(event.dataTransfer?.files);
  };

  const handleStageMouseMove = (event) => {
    if (isFocused) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-py * 4.5).toFixed(2)),
      ry: Number((px * 4.5).toFixed(2)),
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  const handleSubmit = async (event) => {
    event.preventDefault();
    const cleaned = requestText.trim();
    if (cleaned.length < 5) {
      setError("Please describe your request or electrical problem first.");
      return;
    }

    setSubmitting(true);
    setError("");
    setStatusLabel("Submitting your request...");

    try {
      const title = deriveRequestTitle(cleaned);
      const scopePreview =
        cleaned.replace(/\s+/g, " ").length > 180
          ? `${cleaned.replace(/\s+/g, " ").slice(0, 177).trim()}...`
          : cleaned.replace(/\s+/g, " ");
      const clientName = getUserDisplayName(user) || user?.email || "Client Request";

      const created = await createProjectApi({
        name: title,
        client: clientName,
        technical_scope: scopePreview,
        transformer_type: "Pending Analysis",
        standard: "IEC 60076",
        voltage: "Pending Assessment",
        phase: "3 Phase",
        cooling: "Pending Assessment",
        power_rating: "Pending Sizing",
        estimated_cost_egp: 0,
        current_stage: "Engineering",
        status: "In Progress",
        description: cleaned,
      });

      let latestProject = created.project;

      if (attachments.length > 0) {
        for (let i = 0; i < attachments.length; i += 1) {
          setStatusLabel(`Uploading attachment ${i + 1} of ${attachments.length}...`);
          const uploadRes = await uploadProjectDocumentApi(
            latestProject.id,
            attachments[i].file,
          );
          if (uploadRes?.project) {
            latestProject = uploadRes.project;
          }
        }
      }

      upsertProject?.(latestProject);
      navigate(`/user/projects/${latestProject.id}`);
    } catch (err) {
      setError(err.message || "Failed to submit request. Please try again.");
    } finally {
      setSubmitting(false);
      setStatusLabel("");
    }
  };

  return (
    <div className="new-project-page request-composer-page">
      <div className="new-project-navigation">
        <Link to="/user/projects" className="project-back-link">
          <DashboardIcon name="arrowLeft" size={16} />
          Back to My Requests
        </Link>
      </div>

      <header className="new-project-header request-composer-header">
        <div className="new-project-heading">
          <span className="projects-title-icon">
            <DashboardIcon name="sparkles" size={22} />
          </span>
          <div>
            <p className="dashboard-section-label">NEW REQUESTS</p>
            <h1>Submit a New Request</h1>
            <p>
              Tell us about your facility, project, or electrical need in your own words. You can
              also attach supporting files or images if you have them.
            </p>
          </div>
        </div>
      </header>

      <form className="request-composer-form" onSubmit={handleSubmit}>
        {error && (
          <div className="request-composer-error" role="alert">
            <DashboardIcon name="warning" size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* 3D Modern Textarea Stage */}
        <section
          className="request-3d-stage"
          onMouseMove={handleStageMouseMove}
          onMouseLeave={resetTilt}
        >
          <div
            className={`request-3d-shell${isFocused ? " is-focused" : ""}`}
            style={{
              transform: isFocused
                ? "rotateX(0deg) rotateY(0deg) translateY(-4px)"
                : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
            }}
          >
            <div className="request-3d-glow" aria-hidden="true" />
            <div className="request-3d-topbar">
              <div className="request-3d-status">
                <span className="request-3d-dot" />
                <span>REQUEST DETAILS</span>
              </div>
              <span className="request-3d-counter">
                {requestText.length.toLocaleString()} / {MAX_REQUEST_CHARS.toLocaleString()}
              </span>
            </div>

            <div className="request-3d-well">
              <textarea
                id="new-request-textarea"
                className="request-3d-textarea"
                dir="auto"
                rows={8}
                maxLength={MAX_REQUEST_CHARS}
                value={requestText}
                onFocus={() => {
                  setIsFocused(true);
                  resetTilt();
                }}
                onBlur={() => setIsFocused(false)}
                onChange={(e) => {
                  setRequestText(e.target.value);
                  if (error) setError("");
                }}
                placeholder="Describe your request, factory, machines, location, or electrical problem here...&#10;&#10;اكتب تفاصيل طلبك أو مشكلتك هنا بطريقتك العادية (نوع المصنع أو المشروع، المكان، الأحمال المتوقعة، أو أي ملاحظات)..."
                aria-label="Describe your request"
                required
              />
            </div>

            <div className="request-3d-footer">
              <div className="request-quick-chips">
                {QUICK_PROMPTS.map((prompt, index) => (
                  <button
                    key={index}
                    type="button"
                    className="request-quick-chip"
                    onClick={() => {
                      setRequestText(prompt);
                      if (error) setError("");
                    }}
                  >
                    {prompt.length > 48 ? `${prompt.slice(0, 48)}...` : prompt}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Optional File & Image Uploader */}
        <section className="request-upload-card" aria-label="Optional file and image attachments">
          <div className="request-upload-header">
            <div>
              <h2>Attachments</h2>
              <p>Upload spec sheets, PDFs, Word/Excel files, site photos, or nameplate images.</p>
            </div>
            <span className="request-optional-pill">Optional</span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_TYPES}
            onChange={handleFileChange}
            className="request-file-input-hidden"
            aria-label="Upload optional files or images"
          />

          <div
            role="button"
            tabIndex={0}
            className={`request-dropzone-3d${isDragging ? " is-dragging" : ""}`}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <span className="request-dropzone-icon">
              <DashboardIcon name="upload" size={22} />
            </span>
            <div className="request-dropzone-copy">
              <strong>Drop files or images here, or click to browse</strong>
              <span>PDF, DOCX, XLSX, PNG, JPG, WEBP — completely optional</span>
            </div>
            <span className="request-dropzone-browse-pill">Choose Files</span>
          </div>

          {attachments.length > 0 && (
            <div className="request-attachment-grid">
              {attachments.map((item) => (
                <div key={item.id} className="request-attachment-item">
                  {item.isImage && item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="request-attachment-thumb"
                    />
                  ) : (
                    <span className="request-attachment-badge">
                      {getFileExt(item.file.name)}
                    </span>
                  )}

                  <div className="request-attachment-meta">
                    <strong title={item.file.name}>{item.file.name}</strong>
                    <span>{formatBytes(item.file.size)}</span>
                  </div>

                  <button
                    type="button"
                    className="request-attachment-remove"
                    onClick={() => removeAttachment(item.id)}
                    aria-label={`Remove ${item.file.name}`}
                    title="Remove file"
                  >
                    <DashboardIcon name="close" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Actions */}
        <div className="request-composer-actions">
          <Link to="/user/projects" className="project-back-link">
            Cancel
          </Link>

          <button
            type="submit"
            className="request-submit-3d-btn"
            disabled={submitting || !requestText.trim()}
          >
            <DashboardIcon name="send" size={16} />
            <span>
              {submitting
                ? statusLabel || "Submitting..."
                : attachments.length > 0
                  ? `Submit Request (${attachments.length} file${attachments.length === 1 ? "" : "s"})`
                  : "Submit Request"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}

export default NewProject;
