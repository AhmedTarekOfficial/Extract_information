import { useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import DashboardIcon from "../components/dashboard/DashboardIcons";
import { changePasswordApi } from "../services/api";
import { getUserDisplayName, getUserInitials } from "../utils/user";
import "./UserSettings.css";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const settingsMenu = [
  { id: "profile", label: "My Profile", icon: "user" },
  { id: "security", label: "Account & Security", icon: "settings" },
  { id: "notifications", label: "Notifications", icon: "bell" },
  { id: "preferences", label: "Preferences", icon: "filter" },
];

function createSettingsDraft(user) {
  return {
    fullName: user?.name || user?.full_name || "",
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
  const [draftOverrides, setDraftOverrides] = useState({});
  const draft = { ...createSettingsDraft(user), ...draftOverrides };
  const [errors, setErrors] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileImage, setProfileImage] = useState("");
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [passwordStatus, setPasswordStatus] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [notificationPreferences, setNotificationPreferences] = useState({
    projectUpdates: true,
    validationAlerts: true,
    bomDiscrepancies: true,
  });
  const [displayPreferences, setDisplayPreferences] = useState({
    language: "English (EN)",
    units: "Metric (kV, MVA, EGP)",
    compactTables: false,
  });

  const fileInputRef = useRef(null);

  const handleFieldChange = (name, value) => {
    setDraftOverrides((prev) => ({ ...prev, [name]: value }));
    setStatusMessage("");
    setProfileError("");
    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const handleProfileSave = async (event) => {
    event.preventDefault();
    const nextErrors = validateSettings(draft);
    setErrors(nextErrors);
    setStatusMessage("");
    setProfileError("");
    if (Object.keys(nextErrors).length > 0) return;

    setSavingProfile(true);
    try {
      await updateUser({
        name: draft.fullName.trim(),
        email: draft.email.trim().toLowerCase(),
        phone: draft.phone.trim(),
        department: draft.department.trim(),
        engineeringLicenseId: draft.engineeringLicenseId.trim(),
      });
      setDraftOverrides({});
      setStatusMessage("Profile saved to database.");
    } catch (err) {
      setProfileError(err.message || "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (event) => {
    event.preventDefault();
    setPasswordStatus("");
    setPasswordError("");

    if (!passwordForm.currentPassword || !passwordForm.newPassword) {
      setPasswordError("Enter your current and new password.");
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      const res = await changePasswordApi({
        current_password: passwordForm.currentPassword,
        new_password: passwordForm.newPassword,
      });
      setPasswordStatus(res.message || "Password updated.");
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPasswordError(err.message || "Failed to change password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handlePhotoUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setProfileImage(String(reader.result || ""));
    reader.readAsDataURL(file);
  };

  return (
    <div className="user-settings-page">
      <header className="settings-page-header">
        <h1>Settings</h1>
        <p>Manage your database account profile, password security, and workspace preferences.</p>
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
                onClick={() => setActiveSection(item.id)}
              >
                <DashboardIcon name={item.icon} size={16} />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        <div className="settings-main-column">
          {activeSection === "profile" && (
            <>
              <section className="settings-card">
                <div className="settings-card-heading">
                  <h2>Profile Picture</h2>
                  <span className="settings-verified-badge">
                    Role: {user?.role || "employee"}
                  </span>
                </div>

                <div className="settings-profile-content">
                  <div className="settings-avatar">
                    {profileImage ? (
                      <img src={profileImage} alt={getUserDisplayName(user)} />
                    ) : (
                      <span>{getUserInitials(user)}</span>
                    )}
                  </div>
                  <div className="settings-profile-copy">
                    <h3>{getUserDisplayName(user)}</h3>
                    <p>
                      {user?.email}
                      {user?.department ? ` · ${user.department}` : ""}
                    </p>
                    <div className="settings-photo-actions">
                      <button type="button" onClick={() => fileInputRef.current?.click()}>
                        Upload Photo
                      </button>
                      <button type="button" onClick={() => setProfileImage("")}>
                        Remove
                      </button>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="settings-file-input"
                      onChange={handlePhotoUpload}
                    />
                    <small>Recommended 400x400px PNG or JPG.</small>
                  </div>
                </div>
              </section>

              <section className="settings-card">
                <div className="settings-stacked-heading">
                  <h2>Account Details</h2>
                  <p>Changes are persisted directly to your user record in SQLite.</p>
                </div>

                <form className="settings-account-form" onSubmit={handleProfileSave} noValidate>
                  {profileError && (
                    <p className="settings-field-error" role="alert" style={{ marginBottom: "14px" }}>
                      {profileError}
                    </p>
                  )}

                  <div className="settings-form-grid">
                    <div className="settings-field is-full-width">
                      <label htmlFor="settings-name">FULL NAME</label>
                      <input
                        id="settings-name"
                        value={draft.fullName}
                        onChange={(e) => handleFieldChange("fullName", e.target.value)}
                        aria-invalid={Boolean(errors.fullName)}
                      />
                      {errors.fullName && <span className="settings-field-error">{errors.fullName}</span>}
                    </div>

                    <div className="settings-field">
                      <label htmlFor="settings-email">EMAIL ADDRESS</label>
                      <input
                        id="settings-email"
                        type="email"
                        value={draft.email}
                        onChange={(e) => handleFieldChange("email", e.target.value)}
                        aria-invalid={Boolean(errors.email)}
                      />
                      {errors.email && <span className="settings-field-error">{errors.email}</span>}
                    </div>

                    <div className="settings-field">
                      <label htmlFor="settings-phone">PHONE NUMBER</label>
                      <input
                        id="settings-phone"
                        type="tel"
                        value={draft.phone}
                        onChange={(e) => handleFieldChange("phone", e.target.value)}
                        aria-invalid={Boolean(errors.phone)}
                      />
                      {errors.phone && <span className="settings-field-error">{errors.phone}</span>}
                    </div>

                    <div className="settings-field">
                      <label htmlFor="settings-dept">DEPARTMENT / UNIT</label>
                      <input
                        id="settings-dept"
                        value={draft.department}
                        onChange={(e) => handleFieldChange("department", e.target.value)}
                        placeholder="Power Transformers Engineering"
                      />
                    </div>

                    <div className="settings-field">
                      <label htmlFor="settings-license">ENGINEERING LICENSE ID</label>
                      <input
                        id="settings-license"
                        value={draft.engineeringLicenseId}
                        onChange={(e) => handleFieldChange("engineeringLicenseId", e.target.value)}
                        placeholder="ENG-EG-2026-0001"
                      />
                    </div>
                  </div>

                  <div className="settings-form-actions">
                    {statusMessage && (
                      <span className="settings-status-message" role="status">
                        <DashboardIcon name="checkCircle" size={16} />
                        {statusMessage}
                      </span>
                    )}
                    <button
                      type="button"
                      className="settings-cancel-button"
                      onClick={() => {
                        setDraftOverrides({});
                        setErrors({});
                        setStatusMessage("");
                      }}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="settings-save-button" disabled={savingProfile}>
                      {savingProfile ? "Saving..." : "Save Changes"}
                    </button>
                  </div>
                </form>
              </section>
            </>
          )}

          {activeSection === "security" && (
            <section className="settings-card settings-secondary-card">
              <div className="settings-stacked-heading">
                <h2>Account &amp; Security</h2>
                <p>Update your password. Other active sessions will be revoked automatically.</p>
              </div>

              <form className="settings-account-form" onSubmit={handlePasswordChange}>
                {passwordError && (
                  <p className="settings-field-error" role="alert" style={{ marginBottom: "14px" }}>
                    {passwordError}
                  </p>
                )}

                <div className="settings-form-grid">
                  <div className="settings-field is-full-width">
                    <label htmlFor="sec-current">CURRENT PASSWORD</label>
                    <input
                      id="sec-current"
                      type="password"
                      value={passwordForm.currentPassword}
                      onChange={(e) =>
                        setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))
                      }
                      required
                    />
                  </div>
                  <div className="settings-field">
                    <label htmlFor="sec-new">NEW PASSWORD</label>
                    <input
                      id="sec-new"
                      type="password"
                      value={passwordForm.newPassword}
                      onChange={(e) =>
                        setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))
                      }
                      placeholder="Min 8 chars, upper, lower, digit"
                      required
                    />
                  </div>
                  <div className="settings-field">
                    <label htmlFor="sec-confirm">CONFIRM NEW PASSWORD</label>
                    <input
                      id="sec-confirm"
                      type="password"
                      value={passwordForm.confirmPassword}
                      onChange={(e) =>
                        setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))
                      }
                      required
                    />
                  </div>
                </div>

                <div className="settings-form-actions">
                  {passwordStatus && (
                    <span className="settings-status-message" role="status">
                      <DashboardIcon name="checkCircle" size={16} />
                      {passwordStatus}
                    </span>
                  )}
                  <button type="submit" className="settings-save-button" disabled={savingPassword}>
                    {savingPassword ? "Updating..." : "Update Password"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {activeSection === "notifications" && (
            <section className="settings-card settings-secondary-card">
              <div className="settings-stacked-heading">
                <h2>Notifications</h2>
                <p>Configure workspace alerts for project and requirement changes.</p>
              </div>
              <div className="settings-toggle-list">
                <SettingsToggle
                  checked={notificationPreferences.projectUpdates}
                  onChange={(v) => setNotificationPreferences((p) => ({ ...p, projectUpdates: v }))}
                  label="Project status updates"
                  description="Notify when project status or stage changes."
                />
                <SettingsToggle
                  checked={notificationPreferences.validationAlerts}
                  onChange={(v) => setNotificationPreferences((p) => ({ ...p, validationAlerts: v }))}
                  label="Requirement validation alerts"
                  description="Notify when missing requirements or design issues are flagged."
                />
                <SettingsToggle
                  checked={notificationPreferences.bomDiscrepancies}
                  onChange={(v) => setNotificationPreferences((p) => ({ ...p, bomDiscrepancies: v }))}
                  label="BOM & supplier alerts"
                  description="Notify when BOM items require manual review."
                />
              </div>
            </section>
          )}

          {activeSection === "preferences" && (
            <section className="settings-card settings-secondary-card">
              <div className="settings-stacked-heading">
                <h2>Preferences</h2>
                <p>Configure display language and engineering unit formatting.</p>
              </div>
              <div className="settings-preferences-grid">
                <div className="settings-field">
                  <label htmlFor="pref-lang">INTERFACE LANGUAGE</label>
                  <select
                    id="pref-lang"
                    value={displayPreferences.language}
                    onChange={(e) => setDisplayPreferences((p) => ({ ...p, language: e.target.value }))}
                  >
                    <option value="English (EN)">English (EN)</option>
                    <option value="Arabic (AR)">Arabic (AR)</option>
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="pref-units">ENGINEERING UNITS</label>
                  <select
                    id="pref-units"
                    value={displayPreferences.units}
                    onChange={(e) => setDisplayPreferences((p) => ({ ...p, units: e.target.value }))}
                  >
                    <option value="Metric (kV, MVA, EGP)">Metric (kV, MVA, EGP)</option>
                    <option value="Metric (kV, MVA, USD)">Metric (kV, MVA, USD)</option>
                  </select>
                </div>
                <SettingsToggle
                  checked={displayPreferences.compactTables}
                  onChange={(v) => setDisplayPreferences((p) => ({ ...p, compactTables: v }))}
                  label="Compact table rows"
                  description="Show denser rows in My Requests and Requirements Review."
                />
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export default UserSettings;
