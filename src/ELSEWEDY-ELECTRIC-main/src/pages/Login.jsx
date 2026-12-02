import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PasswordInput from "../components/PasswordInput";
import AuthTriangleShowcase from "../components/three/AuthTriangleShowcase";
import { loginWithApi } from "../services/api";
import { getDashboardPathForRole, startUserSessionFromApi } from "../services/demoAuth";
import "../components/AuthLayout.css";
import "./Login.css";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const capabilities = [
  { icon: "chip", title: "AI-Powered Engineering" },
  { icon: "cost", title: "Intelligent Cost Insights" },
  { icon: "workflow", title: "Connected Workflows" },
];

function validateLogin(values) {
  const errors = {};

  if (!values.email.trim()) {
    errors.email = "Work email is required.";
  } else if (!emailPattern.test(values.email.trim())) {
    errors.email = "Enter a valid work email address.";
  }

  if (!values.password) {
    errors.password = "Password is required.";
  }

  return errors;
}

function CapabilityIcon({ name }) {
  if (name === "cost") {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M5 4h14v16H5zM8 8h8M8 12h5M8 16h7"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (name === "workflow") {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
          x="3.5"
          y="3.5"
          width="6.5"
          height="6.5"
          rx="1.4"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <rect
          x="14"
          y="3.5"
          width="6.5"
          height="6.5"
          rx="1.4"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <rect
          x="3.5"
          y="14"
          width="6.5"
          height="6.5"
          rx="1.4"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <rect
          x="14"
          y="14"
          width="6.5"
          height="6.5"
          rx="1.4"
          stroke="currentColor"
          strokeWidth="1.8"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect
        x="6"
        y="6"
        width="12"
        height="12"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <rect
        x="9"
        y="9"
        width="6"
        height="6"
        rx="1"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Login() {
  const navigate = useNavigate();
  const [values, setValues] = useState({ email: "", password: "", remember: false });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const updateField = (name, value) => {
    const nextValues = { ...values, [name]: value };
    setValues(nextValues);
    if (apiError) setApiError("");

    if (errors[name]) {
      const nextError = validateLogin(nextValues)[name];
      setErrors((current) => {
        const updated = { ...current };
        if (nextError) updated[name] = nextError;
        else delete updated[name];
        return updated;
      });
    }
  };

  const handleBlur = (name) => {
    const error = validateLogin(values)[name];
    setErrors((current) => {
      const updated = { ...current };
      if (error) updated[name] = error;
      else delete updated[name];
      return updated;
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validateLogin(values);
    setErrors(nextErrors);
    setApiError("");

    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const result = await loginWithApi(values);
      const session = startUserSessionFromApi(result.user, {
        email: values.email,
        remember: values.remember,
      });
      navigate(getDashboardPathForRole(session.role));
    } catch (error) {
      setApiError(error.message || "Unable to sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <AuthTriangleShowcase
        titleId="login-visual-title"
        title={
          <>
            Welcome Back to Smarter
            <br />
            Engineering.
          </>
        }
        description="Sign in to manage transformer requirements, engineering workflows, bills of materials, and supplier intelligence — all in one place."
        capabilitiesTitleId="login-capabilities-title"
        capabilities={capabilities}
        renderIcon={(name) => <CapabilityIcon name={name} />}
      />

      <section className="auth-form-panel login-form-panel" aria-label="Sign in">
        <div className="auth-form-container">
          <p className="auth-eyebrow">Welcome Back</p>
          <h2 id="login-title" className="auth-form-title">
            Sign in to SWEDEC AI
          </h2>
          <p className="auth-description">
            Enter your credentials to access your SWEDEC AI workspace.
          </p>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className={`auth-field${errors.email ? " has-error" : ""}`}>
              <label htmlFor="login-email">Work Email</label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={values.email}
                onChange={(event) => updateField("email", event.target.value)}
                onBlur={() => handleBlur("email")}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? "login-email-error" : undefined}
                required
              />
              {errors.email && (
                <span id="login-email-error" className="auth-field-error" role="alert">
                  {errors.email}
                </span>
              )}
            </div>

            <PasswordInput
              label="Password"
              name="password"
              value={values.password}
              onChange={(event) => updateField("password", event.target.value)}
              onBlur={() => handleBlur("password")}
              error={errors.password}
              autoComplete="current-password"
              placeholder="Enter your password"
            />

            <div className="auth-options">
              <label className="auth-checkbox">
                <input
                  type="checkbox"
                  checked={values.remember}
                  onChange={(event) => updateField("remember", event.target.checked)}
                />
                Remember Me
              </label>
              <Link to="/forgot-password" className="auth-text-link">
                Forgot Password?
              </Link>
            </div>

            {apiError && (
              <p className="auth-api-error" role="alert">
                {apiError}
              </p>
            )}

            <button type="submit" className="auth-submit" disabled={submitting}>
              {submitting ? "Signing In..." : "Sign In"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          </form>

          <p className="auth-switch">
            Don&apos;t have an account? <Link to="/user-signup">Sign Up</Link>
          </p>
          <Link to="/home" className="auth-back-link">
            ← Back to Home
          </Link>
        </div>
      </section>
    </main>
  );
}

export default Login;
