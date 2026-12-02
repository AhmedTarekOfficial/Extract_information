export const AUTH_ROLES = {
  USER: "user",
  ADMIN: "admin",
};

export const DEMO_AUTH_STORAGE = {
  userProfile: "swedec.ai.demo.user.profile",
  session: "swedec.ai.demo.session",
};

function readStoredValue(key) {
  try {
    const storedValue = sessionStorage.getItem(key) || localStorage.getItem(key);
    return storedValue ? JSON.parse(storedValue) : null;
  } catch {
    return null;
  }
}

function writeStoredValue(key, value, { persist = false } = {}) {
  try {
    const serialized = JSON.stringify(value);
    sessionStorage.setItem(key, serialized);
    if (persist) {
      localStorage.setItem(key, serialized);
    } else {
      localStorage.removeItem(key);
    }
    return true;
  } catch {
    return false;
  }
}

export function createUserRegistrationPayload(values) {
  return {
    role: AUTH_ROLES.USER,
    name: values.name.trim(),
    email: values.email.trim().toLowerCase(),
    phone: values.phone.trim(),
    password: values.password,
    termsAccepted: Boolean(values.terms),
  };
}

export function registerDemoUser(values) {
  const payload = createUserRegistrationPayload(values);
  const user = {
    id: `demo-user-${Date.now()}`,
    role: payload.role,
    name: payload.name,
    email: payload.email,
    phone: payload.phone,
    termsAccepted: payload.termsAccepted,
    createdAt: new Date().toISOString(),
  };

  writeStoredValue(DEMO_AUTH_STORAGE.userProfile, user);
  return user;
}

export function startDemoUserSession(email) {
  const normalizedEmail = email.trim().toLowerCase();
  const storedProfile = readStoredValue(DEMO_AUTH_STORAGE.userProfile);
  const matchingProfile = storedProfile?.email === normalizedEmail ? storedProfile : null;
  const session = {
    role: AUTH_ROLES.USER,
    name: matchingProfile?.name || "User",
    email: normalizedEmail,
    phone: matchingProfile?.phone || "",
    signedInAt: new Date().toISOString(),
  };

  writeStoredValue(DEMO_AUTH_STORAGE.session, session);
  return session;
}

export function startUserSessionFromApi(apiUser, options = {}) {
  const normalizedEmail = (apiUser?.email || options.email || "").trim().toLowerCase();
  const storedProfile = readStoredValue(DEMO_AUTH_STORAGE.userProfile);
  const matchingProfile =
    normalizedEmail && storedProfile?.email === normalizedEmail ? storedProfile : null;

  const session = {
    id: apiUser?.id ?? matchingProfile?.id ?? null,
    username: apiUser?.username || matchingProfile?.username || "",
    role: AUTH_ROLES.USER,
    backendRole: apiUser?.role || matchingProfile?.backendRole || "client",
    name: apiUser?.full_name || options.name || matchingProfile?.name || "User",
    email: normalizedEmail,
    phone: options.phone ?? matchingProfile?.phone ?? "",
    company: options.company ?? matchingProfile?.company ?? "",
    jobTitle: options.jobTitle ?? matchingProfile?.jobTitle ?? "",
    signedInAt: new Date().toISOString(),
  };

  const persist = Boolean(options.remember);
  writeStoredValue(DEMO_AUTH_STORAGE.userProfile, session, { persist });
  writeStoredValue(DEMO_AUTH_STORAGE.session, session, { persist });
  return session;
}

export function getDemoSession() {
  return readStoredValue(DEMO_AUTH_STORAGE.session);
}

export function updateDemoUserProfile(updates) {
  const session = readStoredValue(DEMO_AUTH_STORAGE.session);
  if (!session) return null;

  const nextSession = {
    ...session,
    ...updates,
    role: session.role,
  };

  const persist = Boolean(localStorage.getItem(DEMO_AUTH_STORAGE.session));
  writeStoredValue(DEMO_AUTH_STORAGE.session, nextSession, { persist });

  const storedProfile = readStoredValue(DEMO_AUTH_STORAGE.userProfile);
  if (storedProfile) {
    writeStoredValue(
      DEMO_AUTH_STORAGE.userProfile,
      {
        ...storedProfile,
        ...updates,
      },
      { persist },
    );
  }

  return nextSession;
}

export function clearDemoSession() {
  try {
    sessionStorage.removeItem(DEMO_AUTH_STORAGE.session);
    sessionStorage.removeItem(DEMO_AUTH_STORAGE.userProfile);
    localStorage.removeItem(DEMO_AUTH_STORAGE.session);
    localStorage.removeItem(DEMO_AUTH_STORAGE.userProfile);
  } catch {
    // Continue without persistent browser state.
  }
}

export function getDashboardPathForRole(role) {
  return role === AUTH_ROLES.ADMIN ? "/admin-dashboard" : "/user-dashboard";
}
