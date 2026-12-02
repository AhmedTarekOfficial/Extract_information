import { useState } from "react";
import { Link } from "react-router-dom";
import { LockIcon } from "../components/AuthIcons";
import SuccessModal from "../components/SuccessModal";
import AuthTriangleShowcase from "../components/three/AuthTriangleShowcase";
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
        <circle
          cx="8"
          cy="12"
          r="4.5"
          stroke="currentColor"
          strokeWidth="1.8"
        />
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
  const [modalOpen, setModalOpen] = useState(false);

  const handleSubmit = (event) => {
    event.preventDefault();
    const nextError = validateEmail(email);
    setError(nextError);

    if (!nextError) setModalOpen(true);
  };

  return (
    <main className="login-page forgot-password-page">
      <AuthTriangleShowcase
        titleId="forgot-visual-title"
        title={
          <>
            Secure Access to Your
            <br />
            Workspace.
          </>
        }
        description="Recover access to your engineering workspace and get back to managing your transformer projects with confidence."
        capabilitiesTitleId="forgot-capabilities-title"
        capabilities={securityFeatures}
        renderIcon={(name) => <CapabilityIcon name={name} />}
      />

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
            No worries. Enter your work email address and we&apos;ll send you
            instructions to reset your password.
          </p>

          <form className="forgot-form" onSubmit={handleSubmit} noValidate>
            <div className={`forgot-field${error ? " has-error" : ""}`}>
              <label htmlFor="forgot-email">Work Email</label>
              <div className="forgot-input-wrapper">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect
                    x="3"
                    y="5"
                    width="18"
                    height="14"
                    rx="2.5"
                    stroke="currentColor"
                    strokeWidth="1.7"
                  />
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

            <button type="submit" className="forgot-submit">
              Send Reset Link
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
        title="Password Reset Link Sent Successfully!"
        message="Your email passed frontend validation. No email has been sent in this demo; connect a backend email service to enable actual password recovery."
        onClose={() => setModalOpen(false)}
      />
    </main>
  );
}

export default ForgotPassword;
