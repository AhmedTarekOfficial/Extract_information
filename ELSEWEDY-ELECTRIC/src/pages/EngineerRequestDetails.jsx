import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import MarkdownMessage from "../components/dashboard/MarkdownMessage";
import TransformerCadViewer from "../components/engineer/TransformerCadViewer";
import {
  approveProjectBriefApi,
  clearMultiAgentSessionApi,
  fetchAuthorizedBlobApi,
  fetchMultiAgentSessionApi,
  fetchProjectApi,
  fetchProjectBomApi,
  fetchProjectCadApi,
  sendEngineerBriefChatApi,
} from "../services/api";
import { formatCurrencyAmount, getProjectStatusClass } from "../services/projectData";

const ENGINEER_QUICK_PROMPTS = [
  "Generate a complete IEC 60076 Technical Brief & sizing verification for this client request.",
  "Update cooling to ONAN/ONAF and recalculate rated HV/LV currents & impedance %.",
  "Switch insulation architecture to Cast-Resin Dry-Type (IEC 60076-11) and update the brief.",
  "Add thermal protection instrumentation & OLTC requirements to the Technical Brief.",
];

function getSpecValue(project, key, fallback = "Pending") {
  if (!project) return fallback;
  const direct = project[key];
  if (direct && String(direct).trim()) return direct;
  const nested = project.specifications?.[key];
  if (nested && String(nested).trim()) return nested;
  return fallback;
}

function buildCleanBriefMarkdown(project, bomData = null) {
  if (!project) return "";
  const raw = (project.description || "").trim();

  // If the AI Agent already wrote a structured Markdown brief, display it cleanly
  if (raw && /^#{1,3}\s+/m.test(raw)) {
    return raw;
  }

  // Strip legacy ASCII banner separators if any existed from older saved drafts
  const cleanedNarrative = raw
    .replace(/^TECHNICAL BRIEF SUMMARY.*$/gm, "")
    .replace(/^={4,}$/gm, "")
    .trim();

  const voltage = getSpecValue(project, "voltage", "Pending Assessment");
  const cooling = getSpecValue(project, "cooling", "Pending Assessment");
  const phase = getSpecValue(project, "phase", "3 Phase");
  const power = project.powerRating || "Pending Sizing";
  const txType = project.transformerType || project.specifications?.type || "Pending Analysis";
  const std = project.standard || "IEC 60076";

  const sections = [
    `### Client Requirement Overview`,
    `- **Client:** ${project.client || "Client"}`,
    `- **Request Title:** ${project.name || "Transformer Request"}`,
    `- **Scope & Narrative:** ${cleanedNarrative || project.technicalScope || "No detailed narrative provided yet."}`,
    ``,
    `### Target Engineering Specifications`,
    `- **Rated Power:** ${power}`,
    `- **Voltage Ratio:** ${voltage}`,
    `- **Phases:** ${phase}`,
    `- **Transformer Architecture:** ${txType}`,
    `- **Cooling Class:** ${cooling}`,
    `- **Governing Standard:** ${std}`,
  ];

  if (bomData?.summary) {
    sections.push(
      ``,
      `### Preliminary Active Part & Insulation Basis`,
      `- **Magnetic Core (CRGO Est.):** ${Number(bomData.summary.core_mass_kg || 0).toLocaleString()} kg`,
      `- **Copper Windings (HV + LV Est.):** ${Number(bomData.summary.copper_mass_kg || 0).toLocaleString()} kg`,
      `- **Insulation System:** ${bomData.summary.insulation_type || "Standard"}`,
    );
  }

  sections.push(
    ``,
    `### Engineering Review & Revisions`,
    `- Review the specifications above and request any modifications via the **Technical Brief AI Agent** panel on the right. Every approved change is updated here automatically.`,
  );

  return sections.join("\n");
}

function EngineerRequestDetails() {
  const { projectId } = useParams();
  const { projects = [], upsertProject } = useOutletContext() || {};

  const cachedProject = useMemo(
    () => projects.find((p) => p.id === projectId) || null,
    [projects, projectId],
  );

  const [project, setProject] = useState(cachedProject);
  const [loading, setLoading] = useState(!cachedProject);
  const [activeTab, setActiveTab] = useState("brief"); // "brief" | "bom" | "cad"
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [briefJustUpdated, setBriefJustUpdated] = useState(false);

  // Approve -> Automatic 3D CAD workflow state
  const [approvingAndBuilding, setApprovingAndBuilding] = useState(false);

  // BOM State
  const [bom, setBom] = useState(null);
  const [loadingBom, setLoadingBom] = useState(false);
  const [bomCategory, setBomCategory] = useState("All");

  // Zoo MCP 3D CAD State (automatically populated after Approve Brief)
  const [cadMeta, setCadMeta] = useState(null);
  const [cadGlbBlobUrl, setCadGlbBlobUrl] = useState("");
  const cadBlobRef = useRef("");

  // Embedded Engineer <-> AI Agent Chat (auto-updates the read-only Technical Brief)
  const chatSessionId = `eng-brief-${projectId}`;
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setBriefJustUpdated(false);

    Promise.all([
      fetchProjectApi(projectId),
      fetchProjectBomApi(projectId).catch(() => ({ bom: null })),
    ])
      .then(([projRes, bomRes]) => {
        if (cancelled) return;
        const proj = projRes.project;
        const bomData = bomRes?.bom || null;
        setProject(proj);
        setBom(bomData);
        upsertProject?.(proj);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message || "Could not load request details.");
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setLoadingBom(false);
        }
      });

    // Load previously generated Zoo MCP 3D CAD if already approved & built
    fetchProjectCadApi(projectId)
      .then(async (res) => {
        if (cancelled) return;
        const meta = res?.cad || null;
        setCadMeta(meta);
        if (meta?.files?.glb) {
          try {
            const blob = await fetchAuthorizedBlobApi(meta.files.glb);
            if (cancelled) return;
            if (cadBlobRef.current) URL.revokeObjectURL(cadBlobRef.current);
            const url = URL.createObjectURL(blob);
            cadBlobRef.current = url;
            setCadGlbBlobUrl(url);
          } catch {
            // Keep metadata without blob preview
          }
        } else {
          setCadGlbBlobUrl("");
        }
      })
      .catch(() => {});

    fetchMultiAgentSessionApi(chatSessionId)
      .then((res) => {
        if (cancelled) return;
        const hist = res?.history || [];
        setChatMessages(
          hist.map((m, idx) => ({
            id: `eng-h-${m.id || idx}`,
            role: m.role,
            content: m.content,
          })),
        );
      })
      .catch(() => {
        if (!cancelled) setChatMessages([]);
      });

    return () => {
      cancelled = true;
      if (cadBlobRef.current) {
        URL.revokeObjectURL(cadBlobRef.current);
        cadBlobRef.current = "";
      }
    };
  }, [projectId, chatSessionId, upsertProject]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatSending]);

  // Approve Technical Brief -> AI Agent automatically generates the colored 3D CAD design
  const handleApproveBrief = async () => {
    if (!project || approvingAndBuilding) return;
    setApprovingAndBuilding(true);
    setError("");
    setNotice("Technical Brief approved — AI Agent is automatically generating the 3D CAD design via Zoo MCP...");
    setActiveTab("cad");

    try {
      const res = await approveProjectBriefApi(project.id);
      if (res?.project) {
        setProject(res.project);
        upsertProject?.(res.project);
      }
      if (res?.cad) {
        const meta = res.cad;
        setCadMeta(meta);
        if (meta?.files?.glb) {
          const blob = await fetchAuthorizedBlobApi(meta.files.glb);
          if (cadBlobRef.current) URL.revokeObjectURL(cadBlobRef.current);
          const url = URL.createObjectURL(blob);
          cadBlobRef.current = url;
          setCadGlbBlobUrl(url);
        }
        setNotice(
          `Technical Brief approved & colored 3D CAD automatically generated for ${project.projectNumber}.`,
        );
      } else if (res?.cad_error) {
        setError(`Brief approved, but automatic 3D CAD generation returned an error: ${res.cad_error}`);
      }
    } catch (err) {
      setError(err.message || "Failed to approve Technical Brief and start 3D CAD generation.");
    } finally {
      setApprovingAndBuilding(false);
    }
  };

  // Engineer <-> AI Agent chat: Agent automatically updates the read-only Technical Brief & BOM
  const sendEngineerChat = async (rawPrompt) => {
    const cleaned = rawPrompt.trim();
    if (!cleaned || chatSending || !project) return;

    setChatMessages((prev) => [
      ...prev,
      {
        id: `eng-u-${Date.now()}`,
        role: "user",
        content: cleaned,
      },
    ]);
    setChatInput("");
    setChatSending(true);
    setError("");

    try {
      const res = await sendEngineerBriefChatApi(project.id, {
        message: cleaned,
        session_id: chatSessionId,
      });

      setChatMessages((prev) => [
        ...prev,
        {
          id: `eng-a-${Date.now()}`,
          role: "assistant",
          content: res.reply || "No response returned.",
          briefUpdated: Boolean(res.brief_updated),
          changeSummary: res.change_summary || "",
        },
      ]);

      if (res.brief_updated && res.project) {
        setProject(res.project);
        upsertProject?.(res.project);
        if (res.bom) setBom(res.bom);
        setBriefJustUpdated(true);
        setNotice(
          res.change_summary
            ? `AI Agent automatically updated the Technical Brief: ${res.change_summary}`
            : `AI Agent automatically updated the Technical Brief for ${project.projectNumber}.`,
        );
      }
    } catch (err) {
      setError(err.message || "Failed to communicate with the Engineering AI Agent.");
    } finally {
      setChatSending(false);
    }
  };

  const handleResetChat = async () => {
    try {
      await clearMultiAgentSessionApi(chatSessionId);
    } catch {
      // Ignore
    }
    setChatMessages([]);
  };

  const handleDownloadCadFile = async (endpoint, filename) => {
    if (!endpoint) return;
    try {
      const blob = await fetchAuthorizedBlobApi(endpoint);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || `Failed to download ${filename}.`);
    }
  };

  const handleExportBomCsv = () => {
    if (!bom?.items?.length || !project) return;
    const headers = ["Code", "Component", "Category", "Specification", "Quantity", "Unit", "Standard", "Status"];
    const rows = bom.items.map((item) => [
      item.code,
      item.component,
      item.category,
      item.specification,
      item.quantity,
      item.unit,
      item.standard,
      item.status,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${project.projectNumber}-BOM.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const bomCategories = useMemo(() => {
    const items = bom?.items || [];
    return ["All", ...Array.from(new Set(items.map((i) => i.category)))];
  }, [bom]);

  const filteredBomItems = useMemo(() => {
    const items = bom?.items || [];
    if (bomCategory === "All") return items;
    return items.filter((i) => i.category === bomCategory);
  }, [bom, bomCategory]);

  const voltageVal = getSpecValue(project, "voltage", "Pending");
  const coolingVal = getSpecValue(project, "cooling", "Pending");
  const phaseVal = getSpecValue(project, "phase", "3 Phase");
  const txTypeVal = project?.transformerType || project?.specifications?.type || "Pending";

  const isDryType = useMemo(() => {
    const text = `${txTypeVal} ${coolingVal} ${cadMeta?.design_params?.architecture || ""}`;
    return text.toLowerCase().includes("dry");
  }, [txTypeVal, coolingVal, cadMeta]);

  const formattedBriefMarkdown = useMemo(
    () => buildCleanBriefMarkdown(project, bom),
    [project, bom],
  );

  const isApprovedWithCad = Boolean(project?.designValidated && cadMeta?.files?.glb);

  if (loading && !project) {
    return (
      <div className="eng-details-page">
        <div className="eng-card-3d" style={{ padding: "36px", textAlign: "center", color: "#8b95a7" }}>
          Loading engineering workspace...
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="eng-details-page">
        <div className="eng-card-3d" style={{ padding: "36px", textAlign: "center" }}>
          <h2 style={{ color: "#ffffff", marginBottom: "8px" }}>Request not found</h2>
          <p style={{ color: "#8b95a7", fontSize: "13px", marginBottom: "18px" }}>
            {error || `Request "${projectId}" is unavailable.`}
          </p>
          <Link to="/engineer/requests" className="eng-open-btn">
            <DashboardIcon name="arrowLeft" size={14} />
            <span>Back to Client Requests</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="eng-details-page">
      <div>
        <Link to="/engineer/requests" className="project-back-link">
          <DashboardIcon name="arrowLeft" size={15} />
          Back to Client Requests
        </Link>
      </div>

      {/* Header — Status badge is read-only (AI-controlled); Approve Brief triggers automatic 3D Design */}
      <header className="eng-card-3d eng-details-header">
        <div>
          <span className="eng-page-eyebrow">{project.projectNumber} · ENGINEERING REVIEW</span>
          <div className="eng-details-title-row">
            <h1>{project.name}</h1>
            <span
              className={`projects-status-badge is-${getProjectStatusClass(project.status)}`}
              title="Status is managed automatically by the AI Agent"
            >
              <i aria-hidden="true" />
              {project.status}
            </span>
          </div>
          <div className="eng-details-meta">
            <span>Client: <strong>{project.client}</strong></span>
            <span>Rating: <strong>{project.powerRating || "Pending"}</strong></span>
            <span>Voltage: <strong>{voltageVal}</strong></span>
            <span>Standard: <strong>{project.standard || "IEC 60076"}</strong></span>
          </div>
        </div>

        <div className="eng-details-actions">
          {isApprovedWithCad && !approvingAndBuilding ? (
            <span className="eng-approved-pill">
              <DashboardIcon name="check" size={14} />
              <span>Brief Approved · 3D Ready</span>
            </span>
          ) : (
            <button
              type="button"
              className="eng-primary-btn"
              onClick={handleApproveBrief}
              disabled={approvingAndBuilding}
            >
              <DashboardIcon name="check" size={15} />
              <span>
                {approvingAndBuilding
                  ? "Approving & Building 3D CAD..."
                  : "Approve Brief"}
              </span>
            </button>
          )}
        </div>
      </header>

      {notice && (
        <div className="eng-notice-toast" role="status">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            style={{ background: "none", border: "none", color: "inherit", cursor: "pointer" }}
            aria-label="Dismiss"
          >
            <DashboardIcon name="close" size={14} />
          </button>
        </div>
      )}

      {error && (
        <div className="eng-alert-error" role="alert">
          {error}
        </div>
      )}

      {/* 3D Segmented Workspace Tabs */}
      <nav className="eng-tabs-bar" role="tablist" aria-label="Engineering views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "brief"}
          className={`eng-tab-btn${activeTab === "brief" ? " is-active" : ""}`}
          onClick={() => setActiveTab("brief")}
        >
          <DashboardIcon name="document" size={15} />
          <span>Technical Brief &amp; Agent Chat</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "bom"}
          className={`eng-tab-btn${activeTab === "bom" ? " is-active" : ""}`}
          onClick={() => setActiveTab("bom")}
        >
          <DashboardIcon name="cube" size={15} />
          <span>BOM Materials</span>
          {bom?.summary?.total_items ? (
            <span className="eng-tab-pill-muted">{bom.summary.total_items}</span>
          ) : null}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "cad"}
          className={`eng-tab-btn${activeTab === "cad" ? " is-active" : ""}`}
          onClick={() => setActiveTab("cad")}
        >
          <DashboardIcon name="sparkles" size={15} />
          <span>3D Design</span>
          <span className="eng-tab-pill-muted">
            {approvingAndBuilding ? "Building..." : cadMeta ? "Ready" : "Auto"}
          </span>
        </button>
      </nav>

      {/* ================================================================= */}
      {/* TAB 1: READ-ONLY 3D TECHNICAL BRIEF + AUTO-UPDATING AGENT CHAT    */}
      {/* ================================================================= */}
      {activeTab === "brief" && (
        <div className="eng-brief-grid">
          <div className="eng-brief-left">
            {/* Read-Only 3D Modern Technical Brief Panel (AI-Agent Managed) */}
            <section className="eng-brief-3d-shell" aria-label="Technical Brief Summary">
              <div className="eng-brief-3d-topbar">
                <div className="eng-brief-3d-title">
                  <span className="eng-sidebar-dot" />
                  <span>TECHNICAL BRIEF SUMMARY</span>
                </div>
                <div className="eng-brief-3d-actions">
                  {briefJustUpdated && (
                    <span className="eng-brief-updated-pill">Updated by AI Agent</span>
                  )}
                  <span className="eng-brief-readonly-pill">AI-Managed · Read-Only</span>
                </div>
              </div>

              {/* Clean Key Engineering Parameters Strip */}
              <div className="eng-brief-specs-strip">
                <div className="eng-brief-spec-tile">
                  <span>Rated Power</span>
                  <strong>{project.powerRating || "Pending"}</strong>
                </div>
                <div className="eng-brief-spec-tile">
                  <span>Voltage Ratio</span>
                  <strong>{voltageVal}</strong>
                </div>
                <div className="eng-brief-spec-tile">
                  <span>Architecture</span>
                  <strong>{txTypeVal}</strong>
                </div>
                <div className="eng-brief-spec-tile">
                  <span>Cooling Class</span>
                  <strong>{coolingVal}</strong>
                </div>
                <div className="eng-brief-spec-tile">
                  <span>Phases</span>
                  <strong>{phaseVal}</strong>
                </div>
                <div className="eng-brief-spec-tile">
                  <span>Standard</span>
                  <strong>{project.standard || "IEC 60076"}</strong>
                </div>
              </div>

              {/* Recessed 3D Read-Only Structured Document Well */}
              <div className="eng-brief-3d-well eng-brief-doc-well" dir="auto">
                <div className="eng-brief-doc-body">
                  <MarkdownMessage content={formattedBriefMarkdown} />
                </div>
              </div>

              <div className="eng-brief-3d-footer">
                <span>
                  Read-only engineering brief · To modify any specification or requirement, instruct
                  the <strong>Technical Brief AI Agent</strong> on the right — updates apply
                  automatically, then click <strong>Approve Brief</strong> to trigger 3D CAD design.
                </span>
              </div>
            </section>

            {/* Client Uploaded Documents */}
            <section className="eng-card-3d eng-section-card">
              <div className="eng-section-head">
                <h2>Client Attachments</h2>
                <span>{project.documents?.length || 0} file(s)</span>
              </div>
              {project.documents?.length ? (
                <div className="eng-attachments-list">
                  {project.documents.map((doc) => (
                    <div key={doc.id || doc.name} className="eng-attachment-chip">
                      <DashboardIcon name="document" size={14} />
                      <span>{doc.name}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ color: "#8b95a7", fontSize: "12.5px" }}>
                  No optional files or images were attached by the client.
                </p>
              )}
            </section>
          </div>

          {/* Right Column: Live Engineer <-> AI Agent Technical Brief Revision Chat */}
          <aside className="eng-card-3d eng-chat-panel" aria-label="Technical Brief Agent Chat">
            <div className="eng-chat-header">
              <div className="eng-chat-header-title">
                <span className="eng-sidebar-dot" />
                <div>
                  <strong>Technical Brief AI Agent</strong>
                  <small>Auto-Syncs Technical Brief &amp; BOM</small>
                </div>
              </div>
              {chatMessages.length > 0 && (
                <button
                  type="button"
                  className="eng-secondary-btn"
                  onClick={handleResetChat}
                  disabled={chatSending}
                  style={{ padding: "5px 10px", fontSize: "11px" }}
                >
                  Reset
                </button>
              )}
            </div>

            <div className="eng-chat-quick-bar">
              {ENGINEER_QUICK_PROMPTS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="eng-chat-quick-chip"
                  disabled={chatSending}
                  onClick={() => sendEngineerChat(q)}
                >
                  {q.length > 46 ? `${q.slice(0, 46)}...` : q}
                </button>
              ))}
            </div>

            <div className="eng-chat-messages" aria-live="polite">
              {chatMessages.length === 0 ? (
                <div className="eng-chat-empty">
                  <strong>Revise This Technical Brief via AI Agent</strong>
                  Tell the Engineering Agent any changes you need (power rating, voltages, cooling,
                  insulation, IEC/IEEE clauses) for{" "}
                  <strong style={{ display: "inline" }}>{project.projectNumber}</strong> — it will
                  update the Technical Brief automatically.
                </div>
              ) : (
                chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`eng-chat-msg ${m.role === "user" ? "is-user" : "is-assistant"}`}
                    dir="auto"
                  >
                    {m.role === "assistant" ? (
                      <>
                        <MarkdownMessage content={m.content} />
                        {m.briefUpdated && (
                          <div className="eng-chat-autosync-tag">
                            <DashboardIcon name="check" size={12} />
                            <span>
                              Brief updated automatically
                              {m.changeSummary ? ` · ${m.changeSummary}` : ""}
                            </span>
                          </div>
                        )}
                      </>
                    ) : (
                      m.content
                    )}
                  </div>
                ))
              )}

              {chatSending && (
                <div className="eng-chat-msg is-assistant" style={{ color: "#8b95a7" }}>
                  Analyzing request &amp; updating Technical Brief...
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              className="eng-chat-composer"
              onSubmit={(e) => {
                e.preventDefault();
                sendEngineerChat(chatInput);
              }}
            >
              <input
                type="text"
                dir="auto"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Instruct the AI Agent to revise the Technical Brief..."
                disabled={chatSending}
              />
              <button
                type="submit"
                className="eng-primary-btn"
                disabled={chatSending || !chatInput.trim()}
                style={{ padding: "9px 13px" }}
                aria-label="Send revision prompt"
              >
                <DashboardIcon name="send" size={15} />
              </button>
            </form>
          </aside>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: BOM (EXPECTED TRANSFORMER MANUFACTURING MATERIALS)         */}
      {/* ================================================================= */}
      {activeTab === "bom" && (
        <div className="eng-bom-wrap">
          <div className="eng-kpi-grid">
            <article className="eng-card-3d eng-kpi-card">
              <span>Expected BOM Components</span>
              <div className="eng-kpi-value-row">
                <strong>{bom?.summary?.total_items ?? 0}</strong>
                <small>Line items</small>
              </div>
            </article>

            <article className="eng-card-3d eng-kpi-card">
              <span>Estimated Core (CRGO)</span>
              <div className="eng-kpi-value-row">
                <strong>{(bom?.summary?.core_mass_kg ?? 0).toLocaleString()}</strong>
                <small>kg</small>
              </div>
            </article>

            <article className="eng-card-3d eng-kpi-card">
              <span>Estimated Copper Windings</span>
              <div className="eng-kpi-value-row">
                <strong>{(bom?.summary?.copper_mass_kg ?? 0).toLocaleString()}</strong>
                <small>kg</small>
              </div>
            </article>

            <article className="eng-card-3d eng-kpi-card">
              <span>Insulation / Cost Ref</span>
              <div className="eng-kpi-value-row">
                <strong style={{ fontSize: "18px" }}>
                  {bom?.summary?.estimated_cost_egp
                    ? formatCurrencyAmount(bom.summary.estimated_cost_egp, "EGP")
                    : bom?.summary?.insulation_type || "—"}
                </strong>
                <small>{bom?.summary?.insulation_type}</small>
              </div>
            </article>
          </div>

          <section className="eng-card-3d eng-queue-panel">
            <div className="eng-bom-basis">
              <span>
                <strong>BOM Basis:</strong> {bom?.basis_note || "Computing from Technical Brief..."}
              </span>
              <button type="button" className="eng-secondary-btn" onClick={handleExportBomCsv}>
                <DashboardIcon name="download" size={14} />
                <span>Export BOM (.CSV)</span>
              </button>
            </div>

            <div className="eng-filter-row">
              {bomCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`eng-filter-pill${bomCategory === cat ? " is-active" : ""}`}
                  onClick={() => setBomCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="eng-table-wrap">
              <table className="eng-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Material / Component</th>
                    <th>Category</th>
                    <th>Engineering Specification</th>
                    <th>Est. Qty</th>
                    <th>Standard</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBomItems.map((item) => {
                    const tone =
                      item.status === "Matched"
                        ? "is-ok"
                        : item.status === "Estimated"
                          ? "is-est"
                          : "is-warn";
                    return (
                      <tr key={item.code}>
                        <td style={{ color: "#60a5fa", fontWeight: 700 }}>{item.code}</td>
                        <td style={{ color: "#ffffff", fontWeight: 650 }}>{item.component}</td>
                        <td>{item.category}</td>
                        <td style={{ color: "#cbd5e1" }}>{item.specification}</td>
                        <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                          {Number(item.quantity).toLocaleString()} {item.unit}
                        </td>
                        <td style={{ color: "#8b95a7", whiteSpace: "nowrap" }}>{item.standard}</td>
                        <td>
                          <span className={`eng-status-dot-pill ${tone}`}>{item.status}</span>
                        </td>
                      </tr>
                    );
                  })}
                  {loadingBom && filteredBomItems.length === 0 && (
                    <tr>
                      <td colSpan="7" style={{ textAlign: "center", padding: "30px", color: "#8b95a7" }}>
                        Calculating expected BOM materials...
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: AUTOMATICALLY GENERATED 3D DESIGN (TRIGGERED ON APPROVE)   */}
      {/* ================================================================= */}
      {activeTab === "cad" && (
        <div className="eng-cad-grid">
          <section className="eng-card-3d eng-cad-viewport-live" aria-label="Zoo MCP 3D Transformer CAD Viewport">
            {approvingAndBuilding ? (
              <div className="eng-cad-viewport">
                <div className="eng-cad-badge">
                  <span className="eng-sidebar-dot" />
                  <span>AI Agent · Generating Colored 3D CAD via Zoo MCP</span>
                </div>
                <div className="eng-cad-stage">
                  <div className="eng-cad-generating-pulse" aria-hidden="true" />
                  <h2>Generating Colored 3D Transformer Model...</h2>
                  <p>
                    Brief approved. The AI CAD Agent is automatically compiling parametric KCL
                    geometry and exporting the colored <strong>.GLB</strong> &amp;{" "}
                    <strong>.STEP</strong> assembly for <strong>{project.projectNumber}</strong>.
                  </p>
                </div>
              </div>
            ) : cadGlbBlobUrl ? (
              <TransformerCadViewer
                glbUrl={cadGlbBlobUrl}
                title={`${project.projectNumber} 3D CAD`}
                isDryType={isDryType}
                specs={{
                  voltage: voltageVal,
                  cooling: coolingVal,
                  standard: project.standard,
                  powerRating: project.powerRating,
                }}
                physicalProps={cadMeta?.physical_properties || null}
              />
            ) : (
              <div className="eng-cad-viewport">
                <div className="eng-cad-badge">
                  <span className="eng-sidebar-dot" />
                  <span>Zoo MCP · Automatic CAD Pipeline</span>
                </div>

                <div className="eng-cad-stage">
                  <svg
                    className="eng-cad-blueprint"
                    viewBox="0 0 260 210"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                  >
                    <ellipse cx="130" cy="182" rx="84" ry="16" fill="rgba(0,0,0,0.45)" />
                    <path
                      d="M65 88 L130 56 L195 88 L195 154 L130 184 L65 154 Z"
                      fill="#141926"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="1.4"
                    />
                    <path
                      d="M65 88 L130 118 L195 88 M130 118 L130 184"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="1.4"
                    />
                    <path
                      d="M78 104 L78 150 M90 110 L90 156 M102 116 L102 162 M114 122 L114 168"
                      stroke="rgba(139,149,167,0.55)"
                      strokeWidth="2"
                    />
                    <rect
                      x="144"
                      y="114"
                      width="34"
                      height="42"
                      rx="3"
                      fill="rgba(220,38,38,0.12)"
                      stroke="#dc2626"
                      strokeWidth="1.3"
                      strokeDasharray="4 3"
                    />
                    <g stroke="#f3f4f6" strokeWidth="1.6">
                      <line x1="102" y1="74" x2="102" y2="38" />
                      <line x1="130" y1="64" x2="130" y2="26" />
                      <line x1="158" y1="74" x2="158" y2="38" />
                    </g>
                    <g fill="#dc2626">
                      <circle cx="102" cy="36" r="3.5" />
                      <circle cx="130" cy="24" r="3.5" />
                      <circle cx="158" cy="36" r="3.5" />
                    </g>
                    <rect
                      x="148"
                      y="44"
                      width="42"
                      height="16"
                      rx="8"
                      fill="#181f2f"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="1.3"
                    />
                  </svg>

                  <h2>Awaiting Technical Brief Approval</h2>
                  <p>
                    No manual CAD generation is needed. Once you finish reviewing the Technical
                    Brief and click <strong>Approve Brief</strong> at the top, the AI Agent will
                    automatically generate the interactive colored 3D transformer model here.
                  </p>
                </div>
              </div>
            )}
          </section>

          <aside className="eng-card-3d eng-cad-sidebar">
            <div className="eng-section-head">
              <h2>3D CAD Engineering Output</h2>
              <span>{approvingAndBuilding ? "Building" : cadMeta ? "Generated" : "Pending Approval"}</span>
            </div>

            {cadMeta?.physical_properties ? (
              <div className="eng-cad-param-list">
                <div className="eng-cad-param-row">
                  <span>Architecture</span>
                  <strong>{cadMeta.design_params?.architecture || txTypeVal}</strong>
                </div>
                <div className="eng-cad-param-row">
                  <span>Bounding Box (L×W×H)</span>
                  <strong>
                    {cadMeta.physical_properties.length_mm} × {cadMeta.physical_properties.width_mm} ×{" "}
                    {cadMeta.physical_properties.height_mm} mm
                  </strong>
                </div>
                {cadMeta.physical_properties.volume_m3 != null && (
                  <div className="eng-cad-param-row">
                    <span>B-Rep Volume</span>
                    <strong>{cadMeta.physical_properties.volume_m3} m³</strong>
                  </div>
                )}
                {cadMeta.physical_properties.surface_area_m2 != null && (
                  <div className="eng-cad-param-row">
                    <span>Surface Area</span>
                    <strong>{cadMeta.physical_properties.surface_area_m2} m²</strong>
                  </div>
                )}
              </div>
            ) : (
              <p style={{ color: "#8b95a7", fontSize: "12px", lineHeight: 1.6 }}>
                Physical dimensions, B-Rep volume, and CAD exports (.STEP / .GLB / .KCL) populate
                automatically once the Technical Brief is approved.
              </p>
            )}

            {cadMeta?.files && (
              <div className="eng-cad-exports">
                <button
                  type="button"
                  className="eng-secondary-btn"
                  disabled={!cadMeta.files.step}
                  onClick={() =>
                    handleDownloadCadFile(cadMeta.files.step, `${project.projectNumber}.step`)
                  }
                >
                  <DashboardIcon name="download" size={14} />
                  <span>Download .STEP</span>
                </button>
                <button
                  type="button"
                  className="eng-secondary-btn"
                  disabled={!cadMeta.files.glb}
                  onClick={() =>
                    handleDownloadCadFile(cadMeta.files.glb, `${project.projectNumber}.glb`)
                  }
                >
                  <DashboardIcon name="download" size={14} />
                  <span>Download .GLB</span>
                </button>
                <button
                  type="button"
                  className="eng-secondary-btn"
                  disabled={!cadMeta.files.kcl}
                  onClick={() =>
                    handleDownloadCadFile(cadMeta.files.kcl, `${project.projectNumber}.kcl`)
                  }
                >
                  <DashboardIcon name="document" size={14} />
                  <span>.KCL Source</span>
                </button>
              </div>
            )}

            {cadMeta?.kcl_code && (
              <details className="eng-kcl-details">
                <summary>View Parametric KCL Code</summary>
                <pre dir="ltr">
                  <code>{cadMeta.kcl_code}</code>
                </pre>
              </details>
            )}

            <div className="eng-cad-param-list" style={{ marginTop: "4px" }}>
              <div className="eng-cad-param-row">
                <span>Rated Power</span>
                <strong>{project.powerRating || "Pending"}</strong>
              </div>
              <div className="eng-cad-param-row">
                <span>Voltage Ratio</span>
                <strong>{voltageVal}</strong>
              </div>
              <div className="eng-cad-param-row">
                <span>Cooling</span>
                <strong>{coolingVal}</strong>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default EngineerRequestDetails;
