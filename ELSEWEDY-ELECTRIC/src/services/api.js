import { clearAuthSession, getAuthToken } from "./auth";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

export function readApiError(detail, fallback = "Something went wrong. Please try again.") {
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null;
        return field ? `${field}: ${item.msg}` : item.msg;
      })
      .filter(Boolean)
      .join(" · ");
  }

  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }

  return fallback;
}

export async function apiRequest(endpoint, options = {}) {
  const { body, headers, skipAuth = false, ...rest } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const token = skipAuth ? null : getAuthToken();

  const requestHeaders = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  };

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...rest,
      headers: requestHeaders,
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(
      "Cannot reach the API server. Make sure FastAPI is running on http://127.0.0.1:8000.",
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // No JSON body
  }

  if (response.status === 401 && !skipAuth) {
    clearAuthSession();
  }

  if (!response.ok) {
    const error = new Error(readApiError(data?.detail));
    error.status = response.status;
    throw error;
  }

  return data;
}

// ---- Auth ----
export function loginApi({ email, password, remember = false }) {
  return apiRequest("/auth/login", {
    method: "POST",
    skipAuth: true,
    body: {
      email: email.trim().toLowerCase(),
      password,
      remember: Boolean(remember),
    },
  });
}

export function registerUserApi({ full_name, email, phone, password, accept_terms }) {
  return apiRequest("/auth/register", {
    method: "POST",
    skipAuth: true,
    body: {
      full_name: full_name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone ? phone.trim() : "",
      role: "employee",
      password,
      accept_terms: Boolean(accept_terms),
    },
  });
}

export function registerCompanyApi(payload) {
  return apiRequest("/auth/register-company", {
    method: "POST",
    skipAuth: true,
    body: payload,
  });
}

export function fetchCurrentUserApi() {
  return apiRequest("/auth/me");
}

export function updateProfileApi(payload) {
  return apiRequest("/auth/me", {
    method: "PUT",
    body: payload,
  });
}

export function logoutApi() {
  return apiRequest("/auth/logout", { method: "POST" });
}

export function changePasswordApi({ current_password, new_password }) {
  return apiRequest("/auth/change-password", {
    method: "POST",
    body: { current_password, new_password },
  });
}

export function forgotPasswordApi(email) {
  return apiRequest("/auth/forgot-password", {
    method: "POST",
    skipAuth: true,
    body: { email: email.trim().toLowerCase() },
  });
}

// ---- Workspace ----
export function fetchOverviewApi() {
  return apiRequest("/workspace/overview");
}

export function fetchProjectsApi({ search = "", status = "" } = {}) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (status && status !== "All") params.set("status", status);
  const qs = params.toString();
  return apiRequest(`/workspace/projects${qs ? `?${qs}` : ""}`);
}

export function createProjectApi(payload) {
  return apiRequest("/workspace/projects", {
    method: "POST",
    body: payload,
  });
}

export function fetchProjectApi(projectId) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}`);
}

export function fetchProjectBomApi(projectId) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}/bom`);
}

export function fetchProjectCadApi(projectId) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}/cad`);
}

export function generateProjectCadApi(projectId, { custom_prompt = "", custom_kcl = "" } = {}) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}/cad/generate`, {
    method: "POST",
    body: { custom_prompt, custom_kcl },
  });
}

export function approveProjectBriefApi(projectId) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}/approve`, {
    method: "POST",
  });
}

export function sendEngineerBriefChatApi(projectId, { message, session_id = null }) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}/brief/chat`, {
    method: "POST",
    body: { message, session_id },
  });
}

export function sendClientRequestChatApi(projectId, { message, session_id = null }) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}/client/chat`, {
    method: "POST",
    body: { message, session_id },
  });
}

export async function fetchAuthorizedBlobApi(endpoint) {
  const token = getAuthToken();
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch CAD artifact (${response.status}).`);
  }
  return response.blob();
}

export function updateProjectApi(projectId, payload) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}`, {
    method: "PATCH",
    body: payload,
  });
}

export function deleteProjectApi(projectId) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}`, {
    method: "DELETE",
  });
}

export function uploadProjectDocumentApi(projectId, file) {
  const formData = new FormData();
  formData.append("file", file);
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}/documents`, {
    method: "POST",
    body: formData,
  });
}

export function addRequirementApi(projectId, payload) {
  return apiRequest(`/workspace/projects/${encodeURIComponent(projectId)}/requirements`, {
    method: "POST",
    body: payload,
  });
}

export function updateRequirementApi(projectId, reqCode, payload) {
  return apiRequest(
    `/workspace/projects/${encodeURIComponent(projectId)}/requirements/${encodeURIComponent(reqCode)}`,
    {
      method: "PATCH",
      body: payload,
    },
  );
}

export function fetchActivitiesApi() {
  return apiRequest("/workspace/activities");
}

export function fetchAiHistoryApi() {
  return apiRequest("/workspace/ai/history");
}

export function askAiApi({ question, project_id = null }) {
  return apiRequest("/workspace/ai/ask", {
    method: "POST",
    body: { question, project_id },
  });
}

// ---- Multi-Agent AI Assistant (/agent) ----
export function sendMultiAgentMessageApi({
  message,
  session_id = "default",
  user_role = "client",
}) {
  return apiRequest("/agent/chat", {
    method: "POST",
    body: { message, session_id, user_role },
  });
}

export function clearMultiAgentSessionApi(session_id = "default") {
  return apiRequest(`/agent/sessions/${encodeURIComponent(session_id)}`, {
    method: "DELETE",
  });
}

export function fetchMultiAgentSessionApi(session_id = "default") {
  return apiRequest(`/agent/sessions/${encodeURIComponent(session_id)}`);
}
