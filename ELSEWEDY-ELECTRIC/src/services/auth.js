export const AUTH_ROLES = {
  ADMIN: "admin",
  MANAGER: "manager",
  ENGINEER: "engineer",
  EMPLOYEE: "employee",
  CLIENT: "client",
};

export const ALL_AUTHORIZED_ROLES = [
  AUTH_ROLES.ADMIN,
  AUTH_ROLES.MANAGER,
  AUTH_ROLES.ENGINEER,
  AUTH_ROLES.EMPLOYEE,
  AUTH_ROLES.CLIENT,
];

export const USER_WORKSPACE_ROLES = [
  AUTH_ROLES.EMPLOYEE,
  AUTH_ROLES.CLIENT,
  AUTH_ROLES.ADMIN,
  AUTH_ROLES.MANAGER,
];

export const ENGINEER_WORKSPACE_ROLES = [
  AUTH_ROLES.ENGINEER,
  AUTH_ROLES.ADMIN,
  AUTH_ROLES.MANAGER,
];

export function getDefaultRouteForRole(role) {
  return role === AUTH_ROLES.ENGINEER ? "/engineer/requests" : "/user-dashboard";
}

const TOKEN_KEY = "swedec.ai.auth.token";
const USER_KEY = "swedec.ai.auth.user";

function normalizeUser(apiUser) {
  if (!apiUser) return null;
  return {
    id: apiUser.id,
    username: apiUser.username || "",
    name: apiUser.full_name || apiUser.name || apiUser.username || "User",
    full_name: apiUser.full_name || apiUser.name || "",
    email: apiUser.email || "",
    phone: apiUser.phone || "",
    department: apiUser.department || "",
    engineeringLicenseId: apiUser.engineering_license_id || apiUser.engineeringLicenseId || "",
    role: apiUser.role || AUTH_ROLES.EMPLOYEE,
    accountStatus: apiUser.account_status || "active",
  };
}

export function saveAuthSession({ access_token, user, remember = false }) {
  const normalized = normalizeUser(user);
  try {
    const primary = remember ? localStorage : sessionStorage;
    const secondary = remember ? sessionStorage : localStorage;

    secondary.removeItem(TOKEN_KEY);
    secondary.removeItem(USER_KEY);

    if (access_token) {
      primary.setItem(TOKEN_KEY, access_token);
    }
    if (normalized) {
      primary.setItem(USER_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Storage unavailable
  }
  return normalized;
}

export function updateStoredUser(apiUser) {
  const normalized = normalizeUser(apiUser);
  if (!normalized) return null;
  try {
    const target = localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage;
    target.setItem(USER_KEY, JSON.stringify(normalized));
  } catch {
    // Storage unavailable
  }
  return normalized;
}

export function getAuthToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function getStoredUser() {
  try {
    const raw = sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearAuthSession() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    // Clean any legacy demo keys
    sessionStorage.removeItem("swedec.ai.demo.session");
    sessionStorage.removeItem("swedec.ai.demo.user.profile");
    localStorage.removeItem("swedec.ai.demo.session");
    localStorage.removeItem("swedec.ai.demo.user.profile");
  } catch {
    // Storage unavailable
  }
}

export function hasAllowedRole(user, allowedRoles = ALL_AUTHORIZED_ROLES) {
  if (!user || !user.role) return false;
  return allowedRoles.includes(user.role);
}
