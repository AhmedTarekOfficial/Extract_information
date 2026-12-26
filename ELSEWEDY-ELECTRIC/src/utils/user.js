export function getUserDisplayName(user) {
  return user?.name?.trim() || "User";
}

export function getUserInitials(user) {
  const name = getUserDisplayName(user);
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getUserFirstName(user) {
  return getUserDisplayName(user).split(/\s+/)[0];
}
