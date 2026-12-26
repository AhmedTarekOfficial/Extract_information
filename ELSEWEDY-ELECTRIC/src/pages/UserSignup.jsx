import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import transformerImage from "../assets/login-transformer.png.jpeg";
import { FeatureIcon } from "../components/AuthIcons";
import PasswordInput from "../components/PasswordInput";
import SuccessModal from "../components/SuccessModal";
import { registerUserApi } from "../services/api";
import { saveAuthSession } from "../services/auth";
import "./Login.css";
import "./UserSignup.css";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const initialValues = {
  name: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
  terms: false,
};

const capabilities = [
  { icon: "database", title: "Centralized Engineering Data" },
  { icon: "cube", title: "Intelligent BOM & Supplier Matching" },
  { icon: "secure", title: "Secure, Company-Specific Workspace" },
];

function getEmailError(value) {
  if (!value.trim()) return "Email is required.";
  if (!emailPattern.test(value.trim())) return "Enter a valid email address.";
  return "";
}

function getPhoneError(value) {
  if (!value.trim()) return "Phone number is required.";
  const digits = value.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    return "Enter a valid phone number.";
  }
  return "";
}

function getPasswordError(value) {
  if (!value) return "Password is required.";
  if (value.length < 8) return "Use at least 8 characters.";
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/\d/.test(value)) {
    return "Include uppercase, lowercase, and a number.";
  }
  return "";
}

function validateSignup(values) {
  const errors = {};

  if (values.name.trim().length < 2) errors.name = "Enter your full name.";
  errors.email = getEmailError(values.email);
  errors.phone = getPhoneError(values.phone);
  errors.password = getPasswordError(values.password);

  if (!values.confirmPassword) {
    errors.confirmPassword = "Confirm your password.";
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = "Passwords do not match.";
  }

  if (!values.terms) {
    errors.terms = "You must accept the Terms of Service and Privacy Policy.";
  }

  return Object.fromEntries(Object.entries(errors).filter(([, error]) => error));
}

function UserSignup() {
  const navigate = useNavigate();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const updateField = (name, value) => {
    const nextValues = { ...values, [name]: value };
    setValues(nextValues);
    if (submitError) setSubmitError("");

    const fieldsToValidate =
      name === "password" ? ["password", "confirmPassword"] : [name];
    const hasVisibleError = fieldsToValidate.some((field) => errors[field]);

    if (hasVisibleError) {
      const validation = validateSignup(nextValues);
      setErrors((current) => {
        const updated = { ...current };
        fieldsToValidate.forEach((field) => {
          if (validation[field]) updated[field] = validation[field];
          else delete updated[field];
        });
        return updated;
      });
    }
  };

  const handleBlur = (name) => {
    const error = validateSignup(values)[name];
    setErrors((current) => {
      const updated = { ...current };
      if (error) updated[name] = error;
      else delete updated[name];
      return updated;
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validateSignup(values);
    setErrors(nextErrors);
    setSubmitError("");

    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const response = await registerUserApi({
        full_name: values.name,
        email: values.email,
        phone: values.phone,
        password: values.password,
        accept_terms: values.terms,
      });
      saveAuthSession({
        access_token: response.access_token,
        user: response.user,
        remember: false,
      });
      setModalOpen(true);
    } catch (err) {
      setSubmitError(err.message || "Unable to create account.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDashboardConfirmation = () => {
    setModalOpen(false);
    navigate("/user-dashboard", { replace: true });
  };

  return (
    <main className="login-page user-signup-page">
      <section className="login-visual-panel" aria-labelledby="user-visual-title">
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
          <h1 id="user-visual-title">
            Build Your Smarter Engineering
            <br />
            Workspace.
          </h1>
          <p className="login-visual-description">
            Bring your engineering, procurement, and transformer manufacturing
            workflows together in one intelligent platform.
          </p>

          <div className="login-transformer">
            <img
              src={transformerImage}
              alt="AI-powered transformer engineering visualization"
            />
          </div>
        </div>

        <section className="login-capabilities" aria-labelledby="user-capabilities-title">
          <h2 id="user-capabilities-title">PLATFORM CAPABILITIES</h2>
          <div className="login-capability-grid">
            {capabilities.map((capability) => (
              <article className="login-capability-card" key={capability.title}>
                <span className="login-capability-icon">
                  <FeatureIcon name={capability.icon} />
                </span>
                <h3>{capability.title}</h3>
              </article>
            ))}
          </div>
        </section>
      </section>

      <section
        className="auth-form-panel login-form-panel user-form-panel"
        aria-label="User registration"
      >
        <div className="auth-form-container user-form-card">
          <p className="user-eyebrow">GET STARTED</p>
          <h2 id="user-signup-title" className="user-form-title">
            Create Your Account
          </h2>
          <p className="user-form-description">
            Create your engineering workspace account backed by the VoltSpec database.
          </p>

          <form className="user-form" onSubmit={handleSubmit} noValidate>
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
                }}
              >
                {submitError}
              </div>
            )}

            <div className={`auth-field user-field-full${errors.name ? " has-error" : ""}`}>
              <label htmlFor="user-name">Name</label>
              <input
                id="user-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="Enter your name"
                value={values.name}
                onChange={(event) => updateField("name", event.target.value)}
                onBlur={() => handleBlur("name")}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "user-name-error" : undefined}
                required
              />
              {errors.name && (
                <span id="user-name-error" className="auth-field-error" role="alert">
                  {errors.name}
                </span>
              )}
            </div>

            <div className="user-field-grid">
              <div className={`auth-field${errors.email ? " has-error" : ""}`}>
                <label htmlFor="user-email">Email</label>
                <input
                  id="user-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  value={values.email}
                  onChange={(event) => updateField("email", event.target.value)}
                  onBlur={() => handleBlur("email")}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "user-email-error" : undefined}
                  required
                />
                {errors.email && (
                  <span id="user-email-error" className="auth-field-error" role="alert">
                    {errors.email}
                  </span>
                )}
              </div>

              <div className={`auth-field${errors.phone ? " has-error" : ""}`}>
                <label htmlFor="user-phone">Phone</label>
                <input
                  id="user-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="Enter your Phone Number"
                  value={values.phone}
                  onChange={(event) => updateField("phone", event.target.value)}
                  onBlur={() => handleBlur("phone")}
                  aria-invalid={Boolean(errors.phone)}
                  aria-describedby={errors.phone ? "user-phone-error" : undefined}
                  required
                />
                {errors.phone && (
                  <span id="user-phone-error" className="auth-field-error" role="alert">
                    {errors.phone}
                  </span>
                )}
              </div>
            </div>

            <div className="user-field-grid">
              <PasswordInput
                label="Password"
                name="password"
                value={values.password}
                onChange={(event) => updateField("password", event.target.value)}
                onBlur={() => handleBlur("password")}
                error={errors.password}
                placeholder="Create a strong password"
              />
              <PasswordInput
                label="Confirm Password"
                name="confirmPassword"
                value={values.confirmPassword}
                onChange={(event) => updateField("confirmPassword", event.target.value)}
                onBlur={() => handleBlur("confirmPassword")}
                error={errors.confirmPassword}
                placeholder="Re-enter your password"
              />
            </div>

            <div className="user-terms-wrapper">
              <label className="user-terms">
                <input
                  type="checkbox"
                  checked={values.terms}
                  onChange={(event) => updateField("terms", event.target.checked)}
                  aria-invalid={Boolean(errors.terms)}
                  aria-describedby={errors.terms ? "user-terms-error" : undefined}
                  required
                />
                <span>
                  I agree to the <span className="user-legal-link">Terms of Service</span>{" "}
                  and <span className="user-legal-link">Privacy Policy</span>.
                </span>
              </label>
              {errors.terms && (
                <span id="user-terms-error" className="auth-field-error" role="alert">
                  {errors.terms}
                </span>
              )}
            </div>

            <button type="submit" className="auth-submit user-submit" disabled={submitting}>
              {submitting ? "Creating Account..." : "Create Account"}
            </button>
          </form>

          <p className="user-signin-link">
            Already have an account? <Link to="/login">Sign In</Link>
          </p>
        </div>
      </section>

      <SuccessModal
        open={modalOpen}
        title="Account Created Successfully!"
        message="Your account has been saved to the database and you are now signed in. Click Got It to enter your workspace."
        onClose={() => setModalOpen(false)}
        onConfirm={handleDashboardConfirmation}
      />
    </main>
  );
}

export default UserSignup;
