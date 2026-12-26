import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { fetchCurrentUserApi } from "../../services/api";
import {
  ALL_AUTHORIZED_ROLES,
  clearAuthSession,
  getAuthToken,
  getDefaultRouteForRole,
  getStoredUser,
  hasAllowedRole,
  updateStoredUser,
} from "../../services/auth";

function ProtectedRoute({ children, allowedRoles = ALL_AUTHORIZED_ROLES }) {
  const location = useLocation();
  const token = getAuthToken();
  const [status, setStatus] = useState(() => (token ? "verifying" : "unauthorized"));
  const [verifiedUser, setVerifiedUser] = useState(() => getStoredUser());

  useEffect(() => {
    if (!token) return undefined;

    let cancelled = false;
    fetchCurrentUserApi()
      .then((data) => {
        if (cancelled) return;
        const nextUser = updateStoredUser(data.user);
        setVerifiedUser(nextUser);
        if (!hasAllowedRole(nextUser, allowedRoles)) {
          setStatus("forbidden");
        } else {
          setStatus("authorized");
        }
      })
      .catch(() => {
        if (cancelled) return;
        clearAuthSession();
        setVerifiedUser(null);
        setStatus("unauthorized");
      });

    return () => {
      cancelled = true;
    };
  }, [token, allowedRoles]);

  const effectiveStatus = !token ? "unauthorized" : status;

  if (effectiveStatus === "unauthorized") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (effectiveStatus === "verifying") {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#0d1017",
          color: "#8b95a7",
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: "13px",
        }}
      >
        Verifying session...
      </div>
    );
  }

  if (status === "forbidden" || !hasAllowedRole(verifiedUser, allowedRoles)) {
    return <Navigate to={getDefaultRouteForRole(verifiedUser?.role)} replace />;
  }

  return children;
}

export default ProtectedRoute;
