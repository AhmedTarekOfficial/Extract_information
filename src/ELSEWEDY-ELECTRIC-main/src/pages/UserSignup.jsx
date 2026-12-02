import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FeatureIcon } from "../components/AuthIcons";
import PasswordInput from "../components/PasswordInput";
import SuccessModal from "../components/SuccessModal";
import AuthTriangleShowcase from "../components/three/AuthTriangleShowcase";
import { registerWithApi } from "../services/api";
import {
  getDashboardPathForRole,
  startUserSessionFromApi,
} from "../services/demoAuth";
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
  if (!/[a-z]/.test(value)) return "Include at least one lowercase letter.";
  if (!/[A-Z]/.test(value)) return "Include at least one uppercase letter.";
  if (!/\d/.test(value)) return "Include at least one number.";
  return "";
}

function validateSignup(values) {
  const errors = {};

  if (values.name.trim().length < 3) {
    errors.name = "Enter at least 3 characters for your full name.";
  }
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
  const [apiError, setApiError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [registeredUser, setRegisteredUser] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const updateField = (name, value) => {
    const nextValues = { ...values, [name]: value };
    setValues(nextValues);
    if (apiError) setApiError("");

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
    setApiError("");

    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const result = await registerWithApi({
        full_name: values.name,
        email: values.email,
        phone: values.phone,
        role: "client",
        password: values.password,
        accept_terms: values.terms,
      });
      setRegisteredUser(result.user || null);
      setModalOpen(true);
    } catch (error) {
      setApiError(error.message || "Unable to create account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDashboardConfirmation = () => {
    const session = startUserSessionFromApi(registeredUser, {
      name: values.name.trim(),
      email: values.email,
      phone: values.phone.trim(),
    });
    setModalOpen(false);
    navigate(getDashboardPathForRole(session.role));
  };

  return (
    <main className="login-page user-signup-page">
      <AuthTriangleShowcase
        titleId="user-visual-title"
        title={
          <>
            Build Your Smarter Engineering
            <br />
            Workspace.
          </>
        }
        description="Bring your engineering, procurement, and transformer manufacturing workflows together in one intelligent platform."
        capabilitiesTitleId="user-capabilities-title"
        capabilities={capabilities}
        renderIcon={(name) => <FeatureIcon name={name} />}
      />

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
            Set up your company&apos;s workspace and invite your team when you&apos;re
            ready.
          </p>

          <form className="user-form" onSubmit={handleSubmit} noValidate>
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

            {apiError && (
              <p className="auth-api-error" role="alert">
                {apiError}
              </p>
            )}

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
        message="Your account has been registered with the backend. Select Got It to continue to your User Dashboard."
        onClose={() => setModalOpen(false)}
        onConfirm={handleDashboardConfirmation}
      />
    </main>
  );
}

export default UserSignup;
