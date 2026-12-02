import { useMemo, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import {
  assistantQuestionHistory,
  assistantSuggestedQuestions,
  getAssistantProjectContext,
  getMockAssistantResponse,
} from "../services/aiAssistantData";
import { getMockProjects } from "../services/projectData";
import { getUserFirstName } from "../utils/user";
import "./UserAIAssistant.css";

const demoProjects = getMockProjects();

function UserAIAssistant() {
  const { user } = useOutletContext() || {};
  const [selectedProjectId, setSelectedProjectId] = useState(demoProjects[0].id);
  const [draft, setDraft] = useState("");
  const [responses, setResponses] = useState([]);
  const [recentQuestions, setRecentQuestions] = useState(() => [...assistantQuestionHistory]);
  const [showAllRecent, setShowAllRecent] = useState(false);
  const inputRef = useRef(null);
  const responseCounterRef = useRef(0);

  const selectedProject =
    demoProjects.find((project) => project.id === selectedProjectId) || demoProjects[0];
  const projectContext = useMemo(
    () => getAssistantProjectContext(selectedProject),
    [selectedProject],
  );
  const visibleRecentQuestions = showAllRecent ? recentQuestions : recentQuestions.slice(0, 3);
  const specStatus =
    selectedProject.validationPercentage >= 90
      ? "Verified"
      : selectedProject.validationPercentage >= 80
        ? "In Review"
        : "Pending";
  const validationTone =
    selectedProject.validationPercentage >= 90
      ? "is-success"
      : selectedProject.validationPercentage >= 80
        ? "is-warning"
        : "is-pending";

  const submitQuestion = (rawQuestion, projectId = selectedProjectId) => {
    const question = rawQuestion.trim();
    if (!question) return;

    const targetProject =
      demoProjects.find((project) => project.id === projectId) || selectedProject;
    const response = getMockAssistantResponse(question, targetProject);
    responseCounterRef.current += 1;
    const responseId = `response-${responseCounterRef.current}`;

    setResponses((currentResponses) => [
      ...currentResponses,
      {
        id: responseId,
        question,
        response,
        projectId: targetProject.id,
        projectNumber: targetProject.projectNumber,
      },
    ]);
    setRecentQuestions((currentQuestions) => [
      {
        id: `recent-${responseId}`,
        question,
        time: "Just now",
        projectId: targetProject.id,
      },
      ...currentQuestions,
    ]);
    setDraft("");
  };

  const handleSuggestedQuestion = (question) => {
    setDraft(question);
    submitQuestion(question);
    inputRef.current?.focus();
  };

  const handleRecentQuestion = (item) => {
    setSelectedProjectId(item.projectId);
    setDraft(item.question);
    submitQuestion(item.question, item.projectId);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    submitQuestion(draft);
  };

  return (
    <div className="ai-assistant-page">
      <header className="assistant-page-header">
        <div>
          <h1>AI Assistant</h1>
          <p>Your intelligent assistant for transformer engineering and procurement.</p>
        </div>
        <span className="assistant-ready-badge">
          <i aria-hidden="true" />
          AI Ready
        </span>
      </header>

      <div className="assistant-layout-grid">
        <div className="assistant-main-column">
          <section className="assistant-welcome-card" aria-labelledby="assistant-welcome-title">
            <h2 id="assistant-welcome-title">
              Hello, {getUserFirstName(user)}! How can I help with your engineering workflow today?
            </h2>
            <p>
              Ask questions about project requirements, design validation, BOM components, supplier
              matching, or cost estimates.
            </p>

            <div className="assistant-suggestion-grid">
              {assistantSuggestedQuestions.map((suggestion) => (
                <button
                  key={suggestion.id}
                  type="button"
                  className="assistant-suggestion-card"
                  onClick={() => handleSuggestedQuestion(suggestion.label)}
                >
                  <span className="assistant-suggestion-icon">
                    <DashboardIcon name={suggestion.icon} size={20} />
                  </span>
                  <span>{suggestion.label}</span>
                  <DashboardIcon name="arrowRight" size={14} />
                </button>
              ))}
            </div>
          </section>

          <section className="assistant-summary-card" aria-labelledby="requirements-summary-title">
            <div className="assistant-summary-title-row">
              <h2 id="requirements-summary-title">Project Requirements Summary</h2>
              <span className={`assistant-validation-badge ${validationTone}`}>
                <DashboardIcon name="checkCircle" size={13} />
                {selectedProject.validationPercentage}% Validated
              </span>
            </div>
            <p>
              Here is the extracted engineering requirement specification summary for project{" "}
              <strong>{selectedProject.projectNumber}</strong> based on the uploaded technical dossier.
            </p>

            <div className="assistant-requirements-table-wrapper">
              <table className="assistant-requirements-table">
                <tbody>
                  <tr>
                    <th scope="row">Project ID</th>
                    <td>{selectedProject.projectNumber}</td>
                  </tr>
                  <tr>
                    <th scope="row">Source Reference</th>
                    <td>{projectContext.requirements.sourceReference}</td>
                  </tr>
                  <tr>
                    <th scope="row">Rated Power</th>
                    <td>{projectContext.requirements.ratedPower}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="assistant-summary-actions">
              <button
                type="button"
                onClick={() => handleSuggestedQuestion("Summarize my project requirements.")}
              >
                Summarize my project requirements
                <DashboardIcon name="arrowRight" size={14} />
              </button>
            </div>
          </section>

          {responses.length > 0 && (
            <section
              className="assistant-conversation"
              aria-label="Demo assistant responses"
              aria-live="polite"
            >
              <div className="assistant-conversation-heading">
                <span>
                  <DashboardIcon name="sparkles" size={17} />
                  Demo conversation
                </span>
                <small>{responses.length} response{responses.length === 1 ? "" : "s"}</small>
              </div>

              {responses.map((item) => (
                <article className="assistant-response-item" key={item.id}>
                  <div className="assistant-question-meta">
                    <strong>You</strong>
                    <span>{item.projectNumber}</span>
                  </div>
                  <p className="assistant-asked-question">{item.question}</p>
                  <div className="assistant-answer">
                    <span className="assistant-answer-icon">
                      <DashboardIcon name="sparkles" size={17} />
                    </span>
                    <div>
                      <div className="assistant-answer-meta">
                        <strong>AI Assistant</strong>
                        <span>Predefined demo response</span>
                      </div>
                      <p>{item.response}</p>
                    </div>
                  </div>
                </article>
              ))}
            </section>
          )}

          <form className="assistant-composer" onSubmit={handleSubmit}>
            <div className="assistant-composer-row">
              <DashboardIcon name="sparkles" size={19} />
              <input
                ref={inputRef}
                type="text"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Ask anything about your project..."
                aria-label="Ask the AI Assistant"
                maxLength={500}
              />
              <button type="submit" disabled={!draft.trim()}>
                Send <span aria-hidden="true">➤</span>
              </button>
            </div>
            <p>
              AI-generated responses may require verification. Review technical recommendations
              before making engineering decisions.
            </p>
          </form>
        </div>

        <aside className="assistant-side-column" aria-label="Project assistant context">
          <section className="assistant-context-card" aria-labelledby="project-context-title">
            <div className="assistant-card-title-row">
              <h2 id="project-context-title">Project Context</h2>
              <span className="assistant-active-badge">Active</span>
            </div>

            <label className="assistant-selector-label" htmlFor="assistant-project-selector">
              ACTIVE PROJECT SELECTOR
            </label>
            <div className="assistant-project-select">
              <select
                id="assistant-project-selector"
                value={selectedProject.id}
                onChange={(event) => setSelectedProjectId(event.target.value)}
              >
                {demoProjects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.projectNumber} - {project.name}
                  </option>
                ))}
              </select>
              <DashboardIcon name="chevron" size={15} />
            </div>

            <div className="assistant-context-stats">
              <div className="assistant-context-stat">
                <span>Spec Status</span>
                <strong className={validationTone}>
                  <DashboardIcon
                    name={specStatus === "Verified" ? "checkCircle" : "clock"}
                    size={14}
                  />
                  {specStatus}
                </strong>
              </div>
              <div className="assistant-context-stat">
                <span>Requirements</span>
                <strong className={validationTone}>
                  {selectedProject.validationPercentage}% Validated
                </strong>
              </div>
              <div className="assistant-context-stat">
                <span>Discrepancies</span>
                <strong
                  className={
                    projectContext.requirements.unresolvedDiscrepancies === 0
                      ? "is-success"
                      : "is-warning"
                  }
                >
                  {projectContext.requirements.unresolvedDiscrepancies} Unresolved
                </strong>
              </div>
              <div className="assistant-context-stat">
                <span>Unmatched BOM</span>
                <strong
                  className={
                    projectContext.requirements.unmatchedBomItems === 0
                      ? "is-success"
                      : "is-warning"
                  }
                >
                  {projectContext.requirements.unmatchedBomItems} Item
                  {projectContext.requirements.unmatchedBomItems === 1 ? "" : "s"}
                </strong>
              </div>
            </div>

            <Link className="assistant-view-project" to={`/user/projects/${selectedProject.id}`}>
              <DashboardIcon name="folder" size={17} />
              View Project
              <DashboardIcon name="arrowRight" size={15} />
            </Link>
          </section>

          <section className="assistant-recent-card" aria-labelledby="recent-questions-title">
            <div className="assistant-card-title-row">
              <h2 id="recent-questions-title">Recent Questions</h2>
              <button type="button" onClick={() => setShowAllRecent((current) => !current)}>
                {showAllRecent ? "Show Less" : "View All"}
              </button>
            </div>

            <div className="assistant-recent-list">
              {visibleRecentQuestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="assistant-recent-question"
                  onClick={() => handleRecentQuestion(item)}
                >
                  <span>{item.question}</span>
                  <small>{item.time}</small>
                </button>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

export default UserAIAssistant;
