import { useState } from "react";
import { Link } from "react-router-dom";
import transformerImage from "../assets/login-transformer.png.jpeg";
import { LockIcon } from "../components/AuthIcons";
import SuccessModal from "../components/SuccessModal";
import { forgotPasswordApi } from "../services/api";
import "./Login.css";
import "./ForgotPassword.css";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const securityFeatures = [
  { icon: "shield", title: "Secure Account Recovery" },
  { icon: "building", title: "Company-Specific Workspaces" },
  { icon: "key", title: "Guided Password Reset" },
];

function validateEmail(email) {
  if (!email.trim()) return "Work email is required.";
  if (!emailPattern.test(email.trim())) {
    return "Enter a valid work email address.";
  }
  return "";
}

function CapabilityIcon({ name }) {
  if (name === "building") {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 21V5l8-2v18M12 9h8v12M2 21h20M7 7h2M7 11h2M7 15h2M15 12h2M15 16h2"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (name === "key") {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="8" cy="12" r="4.5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="m11.5 10.5 8 8M16 16l2-2M18 18l2-2"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3 20 6v5.5c0 4.7-3.2 7.8-8 9.5-4.8-1.7-8-4.8-8-9.5V6l8-3Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="m8.5 12 2.3 2.3 4.7-5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalMessage, setModalMessage] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextError = validateEmail(email);
    setError(nextError);

    if (nextError) return;

    setSubmitting(true);
    try {
      const response = await forgotPasswordApi(email);
      setModalMessage(response.message);
      setModalOpen(true);
    } catch (err) {
      setError(err.message || "Unable to process password recovery.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page forgot-password-page">
      <section className="login-visual-panel" aria-labelledby="forgot-visual-title">
        <div className="login-brand-block">
          <Link to="/home" className="login-brand" aria-label="Go to SWEDEC AI home">
            <span className="login-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="m13.4 2-8 11h6.2L9.8 22l8.7-12h-6.1L13.4 2Z"
                  fill="currentColor"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="login-brand-name">SWEDEC AI</span>
          </Link>
          <p className="login-brand-tagline">AI-Powered Transformer Engineering</p>
        </div>

        <div className="login-visual-content">
          <h1 id="forgot-visual-title">
            Secure Access to Your
            <br />
            Workspace.
          </h1>
          <p className="login-visual-description">
            Recover access to your engineering workspace and get back to managing
            your transformer projects with confidence.
          </p>

          <div className="login-transformer">
            <img
              src={transformerImage}
              alt="AI-powered transformer engineering visualization"
            />
          </div>
        </div>

        <section className="login-capabilities" aria-labelledby="forgot-capabilities-title">
          <h2 id="forgot-capabilities-title">PLATFORM CAPABILITIES</h2>
          <div className="login-capability-grid">
            {securityFeatures.map((feature) => (
              <article className="login-capability-card" key={feature.title}>
                <span className="login-capability-icon">
                  <CapabilityIcon name={feature.icon} />
                </span>
                <h3>{feature.title}</h3>
              </article>
            ))}
          </div>
        </section>
      </section>

      <section
        className="auth-form-panel login-form-panel forgot-form-panel"
        aria-label="Password recovery"
      >
        <div className="auth-form-container forgot-form-card">
          <span className="forgot-lock" aria-hidden="true">
            <LockIcon />
          </span>
          <p className="forgot-eyebrow">ACCOUNT RECOVERY</p>
          <h2 id="forgot-password-title" className="forgot-title">
            Forgot Your Password?
          </h2>
          <p className="forgot-description">
            Enter your work email address to initiate account recovery.
          </p>

          <form className="forgot-form" onSubmit={handleSubmit} noValidate>
            <div className={`forgot-field${error ? " has-error" : ""}`}>
              <label htmlFor="forgot-email">Work Email</label>
              <div className="forgot-input-wrapper">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
                  <path
                    d="m4 7 8 6 8-6"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <input
                  id="forgot-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (error) setError(validateEmail(event.target.value));
                  }}
                  onBlur={() => setError(validateEmail(email))}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "forgot-email-error" : undefined}
                  required
                />
              </div>
              {error && (
                <span id="forgot-email-error" className="forgot-error" role="alert">
                  {error}
                </span>
              )}
            </div>

            <button type="submit" className="forgot-submit" disabled={submitting}>
              {submitting ? "Sending..." : "Send Reset Link"}
            </button>
          </form>

          <Link to="/login" className="forgot-back-link">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M19 12H5m6-6-6 6 6 6"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Back to Sign In
          </Link>
        </div>
      </section>

      <SuccessModal
        open={modalOpen}
        title="Recovery Request Submitted"
        message={modalMessage}
        onClose={() => setModalOpen(false)}
      />
    </main>
  );
}

export default ForgotPassword;
