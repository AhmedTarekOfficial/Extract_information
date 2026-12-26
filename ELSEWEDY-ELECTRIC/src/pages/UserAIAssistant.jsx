import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import MarkdownMessage from "../components/dashboard/MarkdownMessage";
import {
  clearMultiAgentSessionApi,
  fetchMultiAgentSessionApi,
  sendMultiAgentMessageApi,
} from "../services/api";
import { getUserFirstName } from "../utils/user";
import "./UserAIAssistant.css";

const SESSION_STORAGE_KEY = "voltspec.ai.session_id";

function getOrCreateSessionId(user) {
  try {
    const saved = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (saved) return saved;
  } catch {
    // Ignore storage errors
  }
  const base = user?.id ? `u${user.id}` : "guest";
  const created = `${base}-${Date.now().toString(36)}`;
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, created);
  } catch {
    // Ignore storage errors
  }
  return created;
}

function UserAIAssistant() {
  const { user } = useOutletContext() || {};
  const [sessionId, setSessionId] = useState(() => getOrCreateSessionId(user));
  const [inputText, setInputText] = useState("");
  const [messages, setMessages] = useState([]);
  const [isDocked, setIsDocked] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [error, setError] = useState("");

  const inputRef = useRef(null);
  const messagesEndRef = useRef(null);

  // Restore persisted SQLite conversation if the user refreshes or returns to this tab
  useEffect(() => {
    let cancelled = false;
    fetchMultiAgentSessionApi(sessionId)
      .then((res) => {
        if (cancelled) return;
        const history = res?.history || [];
        if (history.length > 0) {
          setMessages(
            history.map((m, idx) => ({
              id: `hist-${m.id || idx}`,
              role: m.role,
              content: m.content,
            })),
          );
          setIsDocked(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  useEffect(() => {
    if (isDocked) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, sending, isDocked]);

  const handleFieldMouseMove = (event) => {
    if (isFocused) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-py * 8).toFixed(2)),
      ry: Number((px * 6).toFixed(2)),
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0 });

  const submitMessage = async (rawText) => {
    const cleaned = rawText.trim();
    if (!cleaned || sending) return;

    // Trigger 3D drop-down dock animation immediately on first message
    if (!isDocked) {
      setIsDocked(true);
      resetTilt();
    }

    const userMsg = {
      id: `user-${Date.now()}`,
      role: "user",
      content: cleaned,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setSending(true);
    setError("");

    try {
      // Default to plain, human-friendly client explanations (never dry academic jargon)
      const res = await sendMultiAgentMessageApi({
        message: cleaned,
        session_id: sessionId,
        user_role: "client",
      });

      const assistantMsg = {
        id: `ai-${Date.now()}`,
        role: "assistant",
        content: res.reply || "No response received.",
        status: res.status || "completed",
        questions: res.clarification_questions || [],
        technicalBrief: res.technical_brief || null,
        workers: res.worker_reports || [],
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err.message || "Could not reach the AI Assistant backend.");
    } finally {
      setSending(false);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    submitMessage(inputText);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitMessage(inputText);
    }
  };

  const handleNewChat = async () => {
    try {
      await clearMultiAgentSessionApi(sessionId);
    } catch {
      // Ignore cleanup failures
    }
    setMessages([]);
    setInputText("");
    setError("");
    setSending(false);
    setIsDocked(false);
    const freshId = `${user?.id ? `u${user.id}` : "guest"}-${Date.now().toString(36)}`;
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, freshId);
    } catch {
      // Ignore storage errors
    }
    setSessionId(freshId);
    setTimeout(() => inputRef.current?.focus(), 200);
  };

  return (
    <div className={`ai-3d-stage${isDocked ? " is-docked" : " is-centered"}`}>
      {/* Top minimal bar when chat is active */}
      {isDocked && (
        <header className="ai-3d-topbar">
          <div className="ai-3d-topbar-brand">
            <span className="ai-3d-live-dot" />
            <span>AI Transformer Assistant</span>
          </div>
          <button
            type="button"
            className="ai-3d-reset-btn"
            onClick={handleNewChat}
            disabled={sending}
          >
            <DashboardIcon name="refresh" size={14} />
            <span>New Chat</span>
          </button>
        </header>
      )}

      {/* Centered Hero (fades & collapses smoothly once docked) */}
      <div className={`ai-3d-hero${isDocked ? " is-hidden" : ""}`}>
        <div className="ai-3d-hero-orb" aria-hidden="true">
          <DashboardIcon name="sparkles" size={26} />
        </div>
        <h1>Hi, {getUserFirstName(user)}</h1>
        <p>Ask anything about your transformer project, facility power needs, or specifications.</p>
      </div>

      {/* Conversation Thread (expands smoothly once docked) */}
      {isDocked && (
        <section className="ai-3d-thread" aria-live="polite">
          {messages.map((msg) => (
            <article
              key={msg.id}
              className={`ai-3d-bubble ${msg.role === "user" ? "is-user" : "is-assistant"}`}
            >
              <div className="ai-3d-bubble-body" dir="auto">
                {msg.role === "assistant" ? (
                  <MarkdownMessage content={msg.content} />
                ) : (
                  msg.content
                )}
              </div>

              {msg.role === "assistant" &&
                msg.technicalBrief &&
                Object.keys(msg.technicalBrief).length > 0 && (
                  <details className="ai-3d-brief-details">
                    <summary>
                      <DashboardIcon name="document" size={14} />
                      <span>Technical Brief &amp; Sources</span>
                    </summary>
                    <div className="ai-3d-brief-content" dir="auto">
                      {Array.isArray(msg.technicalBrief.confirmed_requirements) &&
                        msg.technicalBrief.confirmed_requirements.length > 0 && (
                          <div>
                            <strong>Confirmed</strong>
                            <ul>
                              {msg.technicalBrief.confirmed_requirements.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      {Array.isArray(msg.technicalBrief.calculations_and_equations) &&
                        msg.technicalBrief.calculations_and_equations.length > 0 && (
                          <div>
                            <strong>Calculations &amp; Equations</strong>
                            <ul>
                              {msg.technicalBrief.calculations_and_equations.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      {Array.isArray(msg.technicalBrief.sources) &&
                        msg.technicalBrief.sources.length > 0 && (
                          <div>
                            <strong>Sources</strong>
                            <ul>
                              {msg.technicalBrief.sources.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                    </div>
                  </details>
                )}
            </article>
          ))}

          {sending && (
            <div className="ai-3d-thinking">
              <span className="ai-3d-thinking-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>Analyzing your request with engineering agents...</span>
            </div>
          )}

          {error && (
            <div className="ai-3d-error" role="alert">
              <DashboardIcon name="warning" size={16} />
              <span>{error}</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </section>
      )}

      {/* Long 3D Morphing Text Field (animates in 3D down to bottom dock on submit) */}
      <div
        className={`ai-3d-field-anchor${isDocked ? " is-docked" : " is-centered"}`}
        onMouseMove={handleFieldMouseMove}
        onMouseLeave={resetTilt}
      >
        <form
          className={`ai-3d-field-shell${isFocused ? " is-focused" : ""}${isDocked ? " is-docked" : ""}`}
          onSubmit={handleSubmit}
          style={{
            transform: isFocused
              ? "rotateX(0deg) rotateY(0deg) translateY(-3px)"
              : `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          }}
        >
          <span className="ai-3d-field-rim" aria-hidden="true" />
          <span className="ai-3d-field-icon" aria-hidden="true">
            <DashboardIcon name="sparkles" size={18} />
          </span>

          <input
            ref={inputRef}
            type="text"
            className="ai-3d-field-input"
            dir="auto"
            value={inputText}
            onFocus={() => {
              setIsFocused(true);
              resetTilt();
            }}
            onBlur={() => setIsFocused(false)}
            onChange={(e) => {
              setInputText(e.target.value);
              if (error) setError("");
            }}
            onKeyDown={handleKeyDown}
            placeholder="Write your question or transformer request here... / اكتب سؤالك أو طلبك هنا..."
            aria-label="AI Assistant input field"
            disabled={sending}
          />

          <button
            type="submit"
            className="ai-3d-send-btn"
            disabled={sending || !inputText.trim()}
            aria-label="Send message"
            title="Send"
          >
            <DashboardIcon name="send" size={17} />
          </button>
        </form>
      </div>
    </div>
  );
}

export default UserAIAssistant;
