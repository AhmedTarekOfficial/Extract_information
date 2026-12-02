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
  const { body, headers, ...rest } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...rest,
      headers: isFormData
        ? headers
        : {
            "Content-Type": "application/json",
            ...headers,
          },
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(
      "Can't reach the server. Make sure the FastAPI backend is running on port 8000.",
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // Response has no JSON body.
  }

  if (!response.ok) {
    throw new Error(readApiError(data?.detail));
  }

  return data;
}

export function loginWithApi({ email, password, remember = false }) {
  return apiRequest("/auth/login", {
    method: "POST",
    body: {
      email: email.trim().toLowerCase(),
      password,
      remember: Boolean(remember),
    },
  });
}

export function registerWithApi({
  full_name,
  company = null,
  email,
  phone = null,
  role = "client",
  password,
  accept_terms,
}) {
  return apiRequest("/auth/register", {
    method: "POST",
    body: {
      full_name: full_name.trim(),
      company: company ? company.trim() : null,
      email: email.trim().toLowerCase(),
      phone: phone ? phone.trim() : null,
      role,
      password,
      accept_terms: Boolean(accept_terms),
    },
  });
}

export function createOrganizationWithApi({
  name,
  head_office_location = null,
  phone = null,
  email = null,
}) {
  return apiRequest("/organizations", {
    method: "POST",
    body: {
      name: name.trim(),
      head_office_location: head_office_location ? head_office_location.trim() : null,
      phone: phone ? phone.trim() : null,
      email: email ? email.trim().toLowerCase() : null,
    },
  });
}

export function updateUserWithApi(userId, payload) {
  return apiRequest(`/users/${userId}`, {
    method: "PUT",
    body: payload,
  });
}

export function uploadDocumentWithApi(file) {
  const formData = new FormData();
  formData.append("file", file);

  return apiRequest("/file/upload", {
    method: "POST",
    body: formData,
  });
}
