import { Navigate, useLocation } from "react-router-dom";
import { AUTH_ROLES, getDashboardPathForRole, getDemoSession } from "../../services/demoAuth";

function ProtectedRoute({ children }) {
  const location = useLocation();
  const session = getDemoSession();

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (session.role !== AUTH_ROLES.USER) {
    return <Navigate to={getDashboardPathForRole(session.role)} replace />;
  }

  return children;
}

export default ProtectedRoute;
