import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import MarkdownMessage from "../components/dashboard/MarkdownMessage";
import {
  deleteProjectApi,
  fetchMultiAgentSessionApi,
  fetchProjectApi,
  sendClientRequestChatApi,
  uploadProjectDocumentApi,
} from "../services/api";
import { getProjectStatusClass } from "../services/projectData";
import "./ProjectDetails.css";

function getFriendlyStage(project) {
  if (!project) return "Request Received";
  if (project.status === "Completed") return "Ready & Delivered";
  if (project.stage === "3D CAD Ready") return "Design Ready";
  if (project.designValidated) return "In 3D Design";
  if (project.stage === "3D CAD Design") return "In 3D Design";
  return "AI & Engineering Review";
}

function ProjectDetails() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { projects = [], user, upsertProject, removeProject } = useOutletContext() || {};
  const contextProject = projects.find((record) => record.id === projectId);

  const [fetchedProject, setFetchedProject] = useState(null);
  const [loading, setLoading] = useState(!contextProject);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);

  // Client Request AI Follow-Up Chat
  const sessionId = `client-req-${projectId}`;
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);

  const fileInputRef = useRef(null);
  const chatEndRef = useRef(null);
  const autoStartedRef = useRef(new Set());

  const project = contextProject || fetchedProject;

  useEffect(() => {
    let cancelled = false;
    setLoading(!contextProject);
    setError("");

    Promise.all([
      fetchProjectApi(projectId),
      fetchMultiAgentSessionApi(sessionId).catch(() => ({ history: [] })),
    ])
      .then(([projRes, histRes]) => {
        if (cancelled) return;
        const loadedProject = projRes.project;
        setFetchedProject(loadedProject);
        upsertProject?.(loadedProject);

        const hist = histRes?.history || [];
        if (hist.length > 0) {
          setMessages(
            hist.map((m, idx) => ({
              id: `creq-h-${m.id || idx}`,
              role: m.role,
              content: m.content,
            })),
          );
          autoStartedRef.current.add(projectId);
        } else if (
          loadedProject?.description?.trim() &&
          !autoStartedRef.current.has(projectId)
        ) {
          // Automatically kick off the BI AI Assistant once for a newly submitted request
          autoStartedRef.current.add(projectId);
          setSending(true);
          const initialMsg = loadedProject.description.trim();
          setMessages([
            {
              id: `creq-u-init-${Date.now()}`,
              role: "user",
              content: initialMsg,
            },
          ]);
          sendClientRequestChatApi(loadedProject.id, {
            message: initialMsg,
            session_id: sessionId,
          })
            .then((res) => {
              if (cancelled) return;
              if (res?.project) {
                setFetchedProject(res.project);
                upsertProject?.(res.project);
              }
              setMessages((prev) => [
                ...prev,
                {
                  id: `creq-a-init-${Date.now()}`,
                  role: "assistant",
                  content:
                    res.reply ||
                    "Thank you for submitting your request. Our engineering team is reviewing it now.",
                },
              ]);
            })
            .catch(() => {
              if (cancelled) return;
              setMessages((prev) => [
                ...prev,
                {
                  id: `creq-a-fallback-${Date.now()}`,
                  role: "assistant",
                  content:
                    "Your request has been received and forwarded to our engineering team. You can reply here anytime if you'd like to share more details.",
                },
              ]);
            })
            .finally(() => {
              if (!cancelled) setSending(false);
            });
        } else {
          setMessages([]);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFetchedProject(null);
          setError(err.message || "Could not load your request.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const clientSteps = useMemo(() => {
    const hasAiReply = messages.some((m) => m.role === "assistant");
    const approved = Boolean(project?.designValidated);
    const cadOrDone =
      project?.status === "Completed" || project?.stage === "3D CAD Ready";

    return [
      {
        number: 1,
        label: "Request Submitted",
        detail: project?.createdAgo || "Received",
        state: "complete",
      },
      {
        number: 2,
        label: "AI Consultation",
        detail: hasAiReply ? "Active" : "Starting...",
        state: approved ? "complete" : "active",
      },
      {
        number: 3,
        label: "Engineering Review",
        detail: approved ? "Approved" : "In Queue",
        state: approved ? "complete" : "neutral",
      },
      {
        number: 4,
        label: "Design & Proposal",
        detail: cadOrDone ? "Ready" : "Pending",
        state: cadOrDone ? "complete" : approved ? "active" : "neutral",
      },
    ];
  }, [project, messages]);

  const handleUploadFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !project) return;

    setUploading(true);
    setError("");
    try {
      const res = await uploadProjectDocumentApi(project.id, file);
      setFetchedProject(res.project);
      upsertProject?.(res.project);
      setNotice(`Attached "${file.name}" to your request.`);
    } catch (err) {
      setError(err.message || "Failed to upload file.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteRequest = async () => {
    if (!project) return;
    if (!window.confirm(`Delete request ${project.projectNumber}? This cannot be undone.`)) {
      return;
    }
    try {
      await deleteProjectApi(project.id);
      removeProject?.(project.id);
      navigate("/user/projects", { replace: true });
    } catch (err) {
      setError(err.message || "Failed to delete request.");
    }
  };

  const handleSendChat = async (event) => {
    event.preventDefault();
    const cleaned = chatInput.trim();
    if (!cleaned || sending || !project) return;

    setMessages((prev) => [
      ...prev,
      { id: `creq-u-${Date.now()}`, role: "user", content: cleaned },
    ]);
    setChatInput("");
    setSending(true);
    setError("");

    try {
      const res = await sendClientRequestChatApi(project.id, {
        message: cleaned,
        session_id: sessionId,
      });
      if (res?.project) {
        setFetchedProject(res.project);
        upsertProject?.(res.project);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `creq-a-${Date.now()}`,
          role: "assistant",
          content: res.reply || "Thank you — I've noted that down.",
        },
      ]);
    } catch (err) {
      setError(err.message || "Could not send message to the AI Assistant.");
    } finally {
      setSending(false);
    }
  };

  if (loading && !project) {
    return (
      <div className="project-details-page">
        <section className="project-details-not-found">
          <p>Loading your request...</p>
        </section>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="project-details-page">
        <section className="project-details-not-found">
          <DashboardIcon name="warning" size={34} />
          <h1>Request not found</h1>
          <p>
            The request &quot;{projectId}&quot; does not exist or you are not authorized to view it.
          </p>
          <Link to="/user/projects" className="projects-new-button" style={{ marginTop: "8px" }}>
            Back to My Requests
          </Link>
        </section>
      </div>
    );
  }

  const canDelete = user?.role === "admin" || project.ownerUserId === user?.id;

  return (
    <div className="project-details-page client-req-page">
      <nav className="project-details-breadcrumb" aria-label="Breadcrumb">
        <Link to="/user/projects" style={{ color: "inherit", textDecoration: "none" }}>
          My Requests
        </Link>
        <span>/</span>
        <span>{project.projectNumber}</span>
      </nav>

      {/* Clean Client Request Header (Status is read-only; zero engineering buttons) */}
      <header className="project-details-title-row client-req-header">
        <div className="project-details-title-copy">
          <div className="project-details-name-row">
            <h1 dir="auto">{project.name}</h1>
            <span className={`projects-status-badge is-${getProjectStatusClass(project.status)}`}>
              {project.status.toUpperCase()}
            </span>
          </div>
          <p>
            Request <strong>{project.projectNumber}</strong> · Stage:{" "}
            <strong>{getFriendlyStage(project)}</strong> · Submitted {project.createdAgo}
          </p>
        </div>

        <div className="project-details-actions">
          <Link to="/user/projects" className="project-details-secondary-button client-req-link-btn">
            <DashboardIcon name="arrowLeft" size={14} />
            <span>My Requests</span>
          </Link>

          {canDelete && (
            <button
              type="button"
              className="project-details-secondary-button"
              onClick={handleDeleteRequest}
              style={{ color: "#f87171", borderColor: "rgba(239,68,68,0.35)" }}
            >
              Delete Request
            </button>
          )}
        </div>
      </header>

      {notice && (
        <div className="project-details-notice" role="status">
          <DashboardIcon name="checkCircle" size={18} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss">
            <DashboardIcon name="close" size={15} />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            padding: "12px 15px",
            borderRadius: "8px",
            border: "1px solid rgba(239,68,68,0.35)",
            background: "rgba(239,68,68,0.12)",
            color: "#fca5a5",
            fontSize: "12.5px",
          }}
        >
          {error}
        </div>
      )}

      {/* Simple 4-Step Client Progress Tracker */}
      <section className="project-details-card" aria-labelledby="client-progress-title">
        <div className="project-details-card-heading">
          <div className="project-details-section-title">
            <span aria-hidden="true" />
            <h2 id="client-progress-title">Request Progress</h2>
          </div>
          <span style={{ color: "#8b95a7", fontSize: "12px" }}>
            Updated automatically as our AI &amp; engineers review your request
          </span>
        </div>

        <div className="client-req-stepper">
          {clientSteps.map((step) => (
            <div key={step.number} className={`client-req-step is-${step.state}`}>
              <span className="client-req-step-marker">
                {step.state === "complete" ? (
                  <DashboardIcon name="check" size={15} />
                ) : (
                  step.number
                )}
              </span>
              <strong>{step.label}</strong>
              <small>{step.detail}</small>
            </div>
          ))}
        </div>
      </section>

      {/* Main 2-Column Client Workspace: Request Summary & Files + AI Assistant Follow-up */}
      <div className="client-req-grid">
        <div className="client-req-left">
          {/* Submitted Description */}
          <section className="project-details-card">
            <div className="project-details-card-heading" style={{ marginBottom: "14px" }}>
              <div className="project-details-section-title">
                <span aria-hidden="true" />
                <h2>Your Request Details</h2>
              </div>
              <span style={{ color: "#8b95a7", fontSize: "11.5px" }}>{project.projectNumber}</span>
            </div>

            <div className="client-req-description-box" dir="auto">
              {messages.find((m) => m.role === "user")?.content ||
                (project.description && !project.description.trim().startsWith("###")
                  ? project.description
                  : project.technicalScope) ||
                "No description provided."}
            </div>
          </section>

          {/* Optional Attachments */}
          <section className="project-details-card">
            <div className="project-details-card-heading" style={{ marginBottom: "14px" }}>
              <div className="project-details-section-title">
                <span aria-hidden="true" />
                <h2>Your Attachments</h2>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                className="project-details-file-input"
                onChange={handleUploadFile}
              />
              <button
                type="button"
                className="project-details-text-button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                {uploading ? "Uploading..." : "+ Add file or image"}
              </button>
            </div>

            <div className="project-document-list">
              {project.documents.length === 0 ? (
                <div className="project-details-empty">
                  <DashboardIcon name="document" size={24} />
                  <strong>No files attached yet</strong>
                  <span>
                    Optional — you can attach site photos, bills, or PDFs anytime if helpful.
                  </span>
                </div>
              ) : (
                project.documents.map((doc) => (
                  <div className="project-document-row" key={doc.id}>
                    <span className="project-document-icon">
                      <DashboardIcon name="document" size={16} />
                    </span>
                    <div className="project-document-copy">
                      <strong style={{ color: "#f3f4f6", fontSize: "13px" }}>{doc.name}</strong>
                      <small>{doc.detail}</small>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Live Client AI Follow-Up Assistant */}
        <aside className="project-details-card client-req-chat-card" aria-label="AI Assistant Follow-Up">
          <div className="client-req-chat-head">
            <div className="client-req-chat-title">
              <span className="client-req-dot" />
              <div>
                <strong>AI Request Assistant</strong>
                <small>Answers your questions &amp; gathers details for our engineers</small>
              </div>
            </div>
          </div>

          <div className="client-req-chat-body" aria-live="polite">
            {messages.length === 0 && !sending ? (
              <div className="client-req-chat-empty">
                Ask any question about your request or share extra details about your project.
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`client-req-msg ${m.role === "user" ? "is-user" : "is-assistant"}`}
                  dir="auto"
                >
                  {m.role === "assistant" ? (
                    <MarkdownMessage content={m.content} />
                  ) : (
                    m.content
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="client-req-msg is-assistant" style={{ color: "#8b95a7" }}>
                Analyzing your request...
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form className="client-req-chat-composer" onSubmit={handleSendChat}>
            <input
              type="text"
              dir="auto"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Reply to the AI Assistant or add more details..."
              disabled={sending}
            />
            <button
              type="submit"
              className="project-details-primary-button"
              disabled={sending || !chatInput.trim()}
              style={{ padding: "0 14px", height: "38px", borderRadius: "8px" }}
              aria-label="Send message"
            >
              <DashboardIcon name="send" size={15} />
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}

export default ProjectDetails;
