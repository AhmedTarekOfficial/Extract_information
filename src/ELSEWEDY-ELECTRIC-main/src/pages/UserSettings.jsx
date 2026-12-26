import { useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import { getUserDisplayName, getUserInitials } from "../utils/user";
import "./UserSettings.css";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const settingsMenu = [
  { id: "profile", label: "My Profile", icon: "user" },
  { id: "security", label: "Account & Security", icon: "settings" },
  { id: "notifications", label: "Notifications", icon: "bell" },
  { id: "preferences", label: "Preferences", icon: "filter" },
];

const sectionCopy = {
  security: {
    title: "Account & Security",
    description: "Manage demo security preferences for this browser session.",
  },
  notifications: {
    title: "Notifications",
    description: "Choose which workspace updates you want to see in this frontend demo.",
  },
  preferences: {
    title: "Preferences",
    description: "Configure local display and communication preferences.",
  },
};

function createSettingsDraft(user) {
  return {
    fullName: user?.name || "",
    email: user?.email || "",
    phone: user?.phone || "",
    department: user?.department || "",
    engineeringLicenseId: user?.engineeringLicenseId || "",
  };
}

function validateSettings(values) {
  const errors = {};

  if (!values.fullName.trim()) errors.fullName = "Full name is required.";
  if (!values.email.trim()) errors.email = "Email address is required.";
  else if (!emailPattern.test(values.email.trim())) errors.email = "Enter a valid email address.";

  if (values.phone.trim() && values.phone.replace(/\D/g, "").length < 7) {
    errors.phone = "Enter a valid phone number.";
  }

  return errors;
}

function SettingsToggle({ checked, onChange, label, description }) {
  return (
    <label className="settings-toggle-row">
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

function UserSettings() {
  const { user, updateUser } = useOutletContext() || {};
  const [activeSection, setActiveSection] = useState("profile");
  const [draft, setDraft] = useState(() => createSettingsDraft(user));
  const [errors, setErrors] = useState({});
  const [statusMessage, setStatusMessage] = useState("");
  const [profileImage, setProfileImage] = useState("");
  const [securityPreferences, setSecurityPreferences] = useState({
    twoStep: false,
    loginAlerts: true,
  });
  const [notificationPreferences, setNotificationPreferences] = useState({
    projectUpdates: true,
    validationReminders: true,
    bomAlerts: false,
  });
  const [displayPreferences, setDisplayPreferences] = useState({
    language: "EN",
    dateFormat: "DD MMM YYYY",
    weeklySummary: false,
  });
  const fileInputRef = useRef(null);

  const displayName = getUserDisplayName({ name: draft.fullName });
  const profileRole = [
    user?.jobTitle || "Engineering User",
    draft.department || user?.department || "Transformer Engineering",
  ].join(" • ");

  const updateDraftField = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      const nextErrors = { ...current };
      delete nextErrors[field];
      return nextErrors;
    });
    setStatusMessage("");
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const nextErrors = validateSettings(draft);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) return;

    const normalizedValues = {
      name: draft.fullName.trim(),
      email: draft.email.trim().toLowerCase(),
      phone: draft.phone.trim(),
      department: draft.department.trim(),
      engineeringLicenseId: draft.engineeringLicenseId.trim(),
    };

    try {
      const updatedUser = await updateUser?.(normalizedValues);
      if (updatedUser) {
        setDraft(createSettingsDraft(updatedUser));
        setStatusMessage("Changes saved.");
      } else {
        setStatusMessage("Changes saved locally.");
      }
    } catch (error) {
      setStatusMessage(error.message || "Could not save changes to the server.");
    }
  };

  const handleCancel = () => {
    setDraft(createSettingsDraft(user));
    setErrors({});
    setProfileImage("");
    setStatusMessage("");
  };

  const handlePhotoSelection = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setStatusMessage("Please choose a PNG or JPG image.");
      event.target.value = "";
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setStatusMessage("Please choose an image smaller than 2 MB.");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setProfileImage(String(reader.result || ""));
      setStatusMessage("Profile photo preview updated. Photo upload is not connected to a backend.");
    };
    reader.onerror = () => setStatusMessage("The selected image could not be previewed.");
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    setProfileImage("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    setStatusMessage("Profile photo preview removed.");
  };

  const renderField = ({ name, label, value, type = "text", fullWidth = false, placeholder }) => (
    <div className={`settings-field${fullWidth ? " is-full-width" : ""}`}>
      <label htmlFor={`settings-${name}`}>{label}</label>
      <input
        id={`settings-${name}`}
        name={name}
        type={type}
        value={value}
        onChange={(event) => updateDraftField(name, event.target.value)}
        placeholder={placeholder}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `settings-${name}-error` : undefined}
      />
      {errors[name] && (
        <span id={`settings-${name}-error`} className="settings-field-error" role="alert">
          {errors[name]}
        </span>
      )}
    </div>
  );

  return (
    <div className="user-settings-page">
      <header className="settings-page-header">
        <h1>Settings</h1>
        <p>Manage your account, preferences, and workspace configuration.</p>
      </header>

      <div className="settings-layout">
        <aside className="settings-menu-card" aria-label="Settings sections">
          <p>SETTINGS MENU</p>
          <nav>
            {settingsMenu.map((item) => (
              <button
                key={item.id}
                type="button"
                className={activeSection === item.id ? "is-active" : ""}
                aria-current={activeSection === item.id ? "page" : undefined}
                onClick={() => {
                  setActiveSection(item.id);
                  setStatusMessage("");
                }}
              >
                <DashboardIcon name={item.icon} size={18} />
                {item.label}
              </button>
            ))}
          </nav>
        </aside>

        <div className="settings-main-column">
          <div key={activeSection} className="settings-section-stage">
          {activeSection === "profile" ? (
            <>
              <section className="settings-card settings-profile-card" aria-labelledby="profile-picture-title">
                <div className="settings-card-heading">
                  <h2 id="profile-picture-title">Profile Picture</h2>
                  <span className="settings-verified-badge">Verified Engineer</span>
                </div>

                <div className="settings-profile-content">
                  <div className="settings-avatar">
                    {profileImage ? (
                      <img src={profileImage} alt="Profile preview" />
                    ) : (
                      <span>{getUserInitials({ name: draft.fullName })}</span>
                    )}
                  </div>
                  <div className="settings-profile-copy">
                    <h3>{displayName}</h3>
                    <p>{profileRole}</p>
                    <div className="settings-photo-actions">
                      <button type="button" onClick={() => fileInputRef.current?.click()}>
                        Upload Photo
                      </button>
                      <button type="button" onClick={handleRemovePhoto}>
                        Remove
                      </button>
                    </div>
                    <small>Choose a clear profile picture. Recommended 400×400px PNG or JPG.</small>
                    <input
                      ref={fileInputRef}
                      className="settings-file-input"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handlePhotoSelection}
                      aria-label="Choose profile picture"
                    />
                  </div>
                </div>
              </section>

              <section className="settings-card settings-account-card" aria-labelledby="account-details-title">
                <div className="settings-card-heading settings-stacked-heading">
                  <h2 id="account-details-title">Account Details</h2>
                  <p>Update your personal information and corporate credentials.</p>
                </div>

                <form className="settings-account-form" onSubmit={handleSave} noValidate>
                  <div className="settings-form-grid">
                    {renderField({
                      name: "fullName",
                      label: "FULL NAME",
                      value: draft.fullName,
                      fullWidth: true,
                      placeholder: "Enter your full name",
                    })}
                    {renderField({
                      name: "email",
                      label: "EMAIL ADDRESS",
                      value: draft.email,
                      type: "email",
                      placeholder: "name@company.com",
                    })}
                    {renderField({
                      name: "phone",
                      label: "PHONE NUMBER",
                      value: draft.phone,
                      type: "tel",
                      placeholder: "+20 10 1234 5678",
                    })}
                    {renderField({
                      name: "department",
                      label: "DEPARTMENT / UNIT",
                      value: draft.department,
                      placeholder: "Enter your department or unit",
                    })}
                    {renderField({
                      name: "engineeringLicenseId",
                      label: "ENGINEERING LICENSE ID",
                      value: draft.engineeringLicenseId,
                      placeholder: "EGY-ENG-00000",
                    })}
                  </div>

                  <div className="settings-form-actions">
                    {statusMessage && (
                      <p className="settings-status-message" role="status">
                        <DashboardIcon name="checkCircle" size={15} />
                        {statusMessage}
                      </p>
                    )}
                    <button type="button" className="settings-cancel-button" onClick={handleCancel}>
                      Cancel
                    </button>
                    <button type="submit" className="settings-save-button">
                      Save Changes
                    </button>
                  </div>
                </form>
              </section>
            </>
          ) : (
            <section className="settings-card settings-secondary-card" aria-labelledby="settings-section-title">
              <div className="settings-card-heading settings-stacked-heading">
                <h2 id="settings-section-title">{sectionCopy[activeSection].title}</h2>
                <p>{sectionCopy[activeSection].description}</p>
              </div>

              {activeSection === "security" && (
                <div className="settings-toggle-list">
                  <SettingsToggle
                    label="Two-step verification"
                    description="Require an additional verification step during sign in."
                    checked={securityPreferences.twoStep}
                    onChange={(checked) =>
                      setSecurityPreferences((current) => ({ ...current, twoStep: checked }))
                    }
                  />
                  <SettingsToggle
                    label="Login alerts"
                    description="Show an alert when a new demo session is started."
                    checked={securityPreferences.loginAlerts}
                    onChange={(checked) =>
                      setSecurityPreferences((current) => ({ ...current, loginAlerts: checked }))
                    }
                  />
                </div>
              )}

              {activeSection === "notifications" && (
                <div className="settings-toggle-list">
                  <SettingsToggle
                    label="Project status changes"
                    description="Notify me when a project moves to another workflow stage."
                    checked={notificationPreferences.projectUpdates}
                    onChange={(checked) =>
                      setNotificationPreferences((current) => ({ ...current, projectUpdates: checked }))
                    }
                  />
                  <SettingsToggle
                    label="Validation reminders"
                    description="Notify me about requirements that still need review."
                    checked={notificationPreferences.validationReminders}
                    onChange={(checked) =>
                      setNotificationPreferences((current) => ({
                        ...current,
                        validationReminders: checked,
                      }))
                    }
                  />
                  <SettingsToggle
                    label="BOM and procurement alerts"
                    description="Notify me about unmatched components and supplier updates."
                    checked={notificationPreferences.bomAlerts}
                    onChange={(checked) =>
                      setNotificationPreferences((current) => ({ ...current, bomAlerts: checked }))
                    }
                  />
                </div>
              )}

              {activeSection === "preferences" && (
                <div className="settings-preferences-grid">
                  <div className="settings-field">
                    <label htmlFor="settings-language">LANGUAGE</label>
                    <select
                      id="settings-language"
                      value={displayPreferences.language}
                      onChange={(event) =>
                        setDisplayPreferences((current) => ({
                          ...current,
                          language: event.target.value,
                        }))
                      }
                    >
                      <option value="EN">English</option>
                      <option value="AR">Arabic</option>
                    </select>
                  </div>
                  <div className="settings-field">
                    <label htmlFor="settings-date-format">DATE FORMAT</label>
                    <select
                      id="settings-date-format"
                      value={displayPreferences.dateFormat}
                      onChange={(event) =>
                        setDisplayPreferences((current) => ({
                          ...current,
                          dateFormat: event.target.value,
                        }))
                      }
                    >
                      <option value="DD MMM YYYY">DD MMM YYYY</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </select>
                  </div>
                  <SettingsToggle
                    label="Weekly project summary"
                    description="Include a weekly digest preference in this demo session."
                    checked={displayPreferences.weeklySummary}
                    onChange={(checked) =>
                      setDisplayPreferences((current) => ({ ...current, weeklySummary: checked }))
                    }
                  />
                </div>
              )}

              <div className="settings-demo-note">
                <DashboardIcon name="warning" size={16} />
                These controls use React state only. No backend or external service is connected.
              </div>
            </section>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default UserSettings;
