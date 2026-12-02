import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PasswordInput from "../components/PasswordInput";
import SuccessModal from "../components/SuccessModal";
import AuthTriangleShowcase from "../components/three/AuthTriangleShowcase";
import { createOrganizationWithApi, registerWithApi } from "../services/api";
import "./Login.css";
import "./Signup.css";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const initialValues = {
  companyName: "",
  companyEmail: "",
  companySize: "",
  country: "",
  website: "",
  fullName: "",
  jobTitle: "",
  password: "",
  confirmPassword: "",
  terms: false,
};

const companySizeOptions = [
  "1–10 employees",
  "11–50 employees",
  "51–200 employees",
  "201–500 employees",
  "501–1,000 employees",
  "More than 1,000 employees",
];

const countryOptions = [
  "Egypt",
  "Saudi Arabia",
  "United Arab Emirates",
  "United States",
  "United Kingdom",
  "Germany",
  "France",
  "India",
  "Japan",
  "Other",
];

const capabilities = [
  { icon: "database", title: "Centralized Engineering Data" },
  { icon: "cube", title: "Intelligent BOM & Supplier Matching" },
  { icon: "shield", title: "Secure, Company-Specific Workspace" },
];

function getEmailError(value) {
  if (!value.trim()) return "Company work email is required.";
  if (!emailPattern.test(value.trim())) {
    return "Enter a valid company work email address.";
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

function getWebsiteError(value) {
  if (!value.trim()) return "";

  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".")) {
      return "Enter a valid company website URL.";
    }
  } catch {
    return "Enter a valid company website URL.";
  }

  return "";
}

function validateSignup(values) {
  const errors = {};

  if (!values.companyName.trim()) errors.companyName = "Company name is required.";
  errors.companyEmail = getEmailError(values.companyEmail);
  if (!values.companySize) errors.companySize = "Select your company size.";
  if (!values.country.trim()) errors.country = "Country is required.";
  errors.website = getWebsiteError(values.website);
  if (values.fullName.trim().length < 3) {
    errors.fullName = "Enter at least 3 characters for your full name.";
  }
  if (!values.jobTitle.trim()) errors.jobTitle = "Job title is required.";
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

function CapabilityIcon({ name }) {
  if (name === "database") {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <ellipse
          cx="12"
          cy="5.5"
          rx="7.5"
          ry="3"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <path
          d="M4.5 5.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6M4.5 11.5v6c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-6"
          stroke="currentColor"
          strokeWidth="1.8"
        />
      </svg>
    );
  }

  if (name === "cube") {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12v9M8 5.3l8 4.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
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

function Signup() {
  const navigate = useNavigate();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState("");
  const [submitting, setSubmitting] = useState(false);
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
      await registerWithApi({
        full_name: values.fullName,
        company: values.companyName,
        email: values.companyEmail,
        role: "client",
        password: values.password,
        accept_terms: values.terms,
      });

      // Best-effort organization record creation in the backend.
      try {
        await createOrganizationWithApi({
          name: values.companyName,
          head_office_location: values.country,
          email: values.companyEmail,
        });
      } catch {
        // Keep the created administrator account even if organization creation fails.
      }

      setModalOpen(true);
    } catch (error) {
      setApiError(error.message || "Unable to create company workspace. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderInput = ({
    name,
    label,
    type = "text",
    autoComplete,
    placeholder,
    fullWidth = false,
    optional = false,
  }) => {
    const id = `company-${name}`;
    return (
      <div
        className={`company-field${fullWidth ? " company-field-full" : ""}${
          errors[name] ? " has-error" : ""
        }`}
      >
        <label htmlFor={id}>
          {label}
          {optional && <span className="company-optional"> Optional</span>}
        </label>
        <input
          id={id}
          name={name}
          type={type}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={values[name]}
          onChange={(event) => updateField(name, event.target.value)}
          onBlur={() => handleBlur(name)}
          aria-invalid={Boolean(errors[name])}
          aria-describedby={errors[name] ? `${id}-error` : undefined}
          required={!optional}
        />
        {errors[name] && (
          <span id={`${id}-error`} className="company-field-error" role="alert">
            {errors[name]}
          </span>
        )}
      </div>
    );
  };

  const renderSelect = ({ name, label, options }) => {
    const id = `company-${name}`;
    return (
      <div className={`company-field${errors[name] ? " has-error" : ""}`}>
        <label htmlFor={id}>{label}</label>
        <div className="company-select-wrapper">
          <select
            id={id}
            name={name}
            value={values[name]}
            onChange={(event) => updateField(name, event.target.value)}
            onBlur={() => handleBlur(name)}
            aria-invalid={Boolean(errors[name])}
            aria-describedby={errors[name] ? `${id}-error` : undefined}
            required
          >
            <option value="" disabled>
              Select company size
            </option>
            {options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="m7 10 5 5 5-5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        {errors[name] && (
          <span id={`${id}-error`} className="company-field-error" role="alert">
            {errors[name]}
          </span>
        )}
      </div>
    );
  };

  return (
    <main className="login-page signup-page company-signup-page">
      <AuthTriangleShowcase
        titleId="company-visual-title"
        title={
          <>
            Build Your Smarter Engineering
            <br />
            Workspace.
          </>
        }
        description="Bring your engineering, procurement, and transformer manufacturing workflows together in one intelligent platform."
        capabilitiesTitleId="company-capabilities-title"
        capabilities={capabilities}
        renderIcon={(name) => <CapabilityIcon name={name} />}
      />

      <section
        className="auth-form-panel login-form-panel company-form-panel"
        aria-label="Company registration"
      >
        <div className="auth-form-container company-form-card">
          <p className="company-eyebrow">GET STARTED</p>
          <h2 id="company-signup-title" className="company-form-title">
            Create Your Company Account
          </h2>
          <p className="company-form-description">
            Set up your company&apos;s workspace and invite your team when you&apos;re
            ready.
          </p>

          <form className="company-form" onSubmit={handleSubmit} noValidate>
            <section className="company-form-section" aria-labelledby="company-details-title">
              <h3 id="company-details-title">Company Details</h3>
              <div className="company-field-grid">
                {renderInput({
                  name: "companyName",
                  label: "Company Name",
                  autoComplete: "organization",
                  placeholder: "Enter company name",
                })}
                {renderInput({
                  name: "companyEmail",
                  label: "Company Work Email",
                  type: "email",
                  autoComplete: "email",
                  placeholder: "you@company.com",
                })}
                {renderSelect({
                  name: "companySize",
                  label: "Company Size",
                  options: companySizeOptions,
                })}
                <div className={`company-field${errors.country ? " has-error" : ""}`}>
                  <label htmlFor="company-country">Country</label>
                  <div className="company-select-wrapper">
                    <input
                      id="company-country"
                      name="country"
                      type="text"
                      list="company-country-options"
                      autoComplete="country-name"
                      placeholder="Search country"
                      value={values.country}
                      onChange={(event) => updateField("country", event.target.value)}
                      onBlur={() => handleBlur("country")}
                      aria-invalid={Boolean(errors.country)}
                      aria-describedby={errors.country ? "company-country-error" : undefined}
                      required
                    />
                    <datalist id="company-country-options">
                      {countryOptions.map((country) => (
                        <option key={country} value={country} />
                      ))}
                    </datalist>
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="m7 10 5 5 5-5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                  {errors.country && (
                    <span id="company-country-error" className="company-field-error" role="alert">
                      {errors.country}
                    </span>
                  )}
                </div>
                {renderInput({
                  name: "website",
                  label: "Company Website",
                  type: "url",
                  autoComplete: "url",
                  placeholder: "https://company.com",
                  fullWidth: true,
                  optional: true,
                })}
              </div>
            </section>

            <section
              className="company-form-section"
              aria-labelledby="company-administrator-title"
            >
              <h3 id="company-administrator-title">Administrator Account</h3>
              <div className="company-field-grid">
                {renderInput({
                  name: "fullName",
                  label: "Full Name",
                  autoComplete: "name",
                  placeholder: "Enter full name",
                })}
                {renderInput({
                  name: "jobTitle",
                  label: "Job Title",
                  autoComplete: "organization-title",
                  placeholder: "e.g. Engineering Manager",
                })}
                <PasswordInput
                  label="Password"
                  name="password"
                  value={values.password}
                  onChange={(event) => updateField("password", event.target.value)}
                  onBlur={() => handleBlur("password")}
                  error={errors.password}
                  placeholder="Create password"
                />
                <PasswordInput
                  label="Confirm Password"
                  name="confirmPassword"
                  value={values.confirmPassword}
                  onChange={(event) => updateField("confirmPassword", event.target.value)}
                  onBlur={() => handleBlur("confirmPassword")}
                  error={errors.confirmPassword}
                  placeholder="Re-enter password"
                />
              </div>
              <p className="company-password-hint">
                Use at least 8 characters, including an uppercase letter, a lowercase letter, and a number.
              </p>
            </section>

            <div className="company-terms-wrapper">
              <label className="company-terms">
                <input
                  type="checkbox"
                  checked={values.terms}
                  onChange={(event) => updateField("terms", event.target.checked)}
                  aria-invalid={Boolean(errors.terms)}
                  aria-describedby={errors.terms ? "company-terms-error" : undefined}
                  required
                />
                <span>
                  I agree to the <span className="company-legal-link">Terms of Service</span>{" "}
                  and <span className="company-legal-link">Privacy Policy</span>.
                </span>
              </label>
              {errors.terms && (
                <span id="company-terms-error" className="company-field-error" role="alert">
                  {errors.terms}
                </span>
              )}
            </div>

            {apiError && (
              <p className="auth-api-error" role="alert">
                {apiError}
              </p>
            )}

            <button type="submit" className="company-submit" disabled={submitting}>
              {submitting ? "Creating Company Workspace..." : "Create Company Workspace"}
            </button>
          </form>

          <p className="company-signin-link">
            Already have an account? <Link to="/login">Sign In</Link>
          </p>
        </div>
      </section>

      <SuccessModal
        open={modalOpen}
        title="Company Workspace Created!"
        message="Your company workspace and administrator account have been created. Select Got It to continue to Sign In."
        onClose={() => setModalOpen(false)}
        onConfirm={() => {
          setModalOpen(false);
          navigate("/login");
        }}
      />
    </main>
  );
}

export default Signup;
