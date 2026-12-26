import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import transformerImage from "../assets/login-transformer.png.jpeg";
import PasswordInput from "../components/PasswordInput";
import { loginApi } from "../services/api";
import { saveAuthSession } from "../services/auth";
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
        <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.4" stroke="currentColor" strokeWidth="1.8" />
        <rect x="14" y="3.5" width="6.5" height="6.5" rx="1.4" stroke="currentColor" strokeWidth="1.8" />
        <rect x="3.5" y="14" width="6.5" height="6.5" rx="1.4" stroke="currentColor" strokeWidth="1.8" />
        <rect x="14" y="14" width="6.5" height="6.5" rx="1.4" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <rect x="9" y="9" width="6" height="6" rx="1" stroke="currentColor" strokeWidth="1.8" />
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
  const location = useLocation();
  const [values, setValues] = useState({ email: "", password: "", remember: false });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const updateField = (name, value) => {
    const nextValues = { ...values, [name]: value };
    setValues(nextValues);
    if (submitError) setSubmitError("");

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
    setSubmitError("");

    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const response = await loginApi({
        email: values.email,
        password: values.password,
        remember: values.remember,
      });
      saveAuthSession({
        access_token: response.access_token,
        user: response.user,
        remember: values.remember,
      });
      const defaultRoute =
        response.user?.role === "engineer" ? "/engineer/requests" : "/user-dashboard";
      const redirectTo = location.state?.from || defaultRoute;
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setSubmitError(err.message || "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-visual-panel" aria-labelledby="login-visual-title">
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
          <h1 id="login-visual-title">
            Welcome Back to Smarter
            <br />
            Engineering.
          </h1>
          <p className="login-visual-description">
            Sign in to manage transformer requirements, engineering workflows,
            bills of materials, and supplier intelligence — all in one place.
          </p>

          <div className="login-transformer">
            <img
              src={transformerImage}
              alt="AI-powered transformer engineering visualization"
            />
          </div>
        </div>

        <section className="login-capabilities" aria-labelledby="login-capabilities-title">
          <h2 id="login-capabilities-title">PLATFORM CAPABILITIES</h2>
          <div className="login-capability-grid">
            {capabilities.map((capability) => (
              <article className="login-capability-card" key={capability.title}>
                <span className="login-capability-icon">
                  <CapabilityIcon name={capability.icon} />
                </span>
                <h3>{capability.title}</h3>
              </article>
            ))}
          </div>
        </section>
      </section>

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
            {submitError && (
              <div
                role="alert"
                style={{
                  padding: "10px 12px",
                  borderRadius: "6px",
                  border: "1px solid #fecaca",
                  background: "#fef2f2",
                  color: "#b91c1c",
                  fontSize: "12px",
                  marginBottom: "4px",
                }}
              >
                {submitError}
              </div>
            )}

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

            <button type="submit" className="auth-submit" disabled={submitting}>
              {submitting ? "Signing In..." : "Sign In"} <span aria-hidden="true">→</span>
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
