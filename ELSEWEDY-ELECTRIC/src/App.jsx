
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import "./App.css";

import Splash from "./pages/Splash";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import UserSignup from "./pages/UserSignup";
import UserDashboard from "./pages/UserDashboard";
import UserProjects from "./pages/UserProjects";
import UserAIAssistant from "./pages/UserAIAssistant";
import UserSettings from "./pages/UserSettings";
import ProjectDetails from "./pages/ProjectDetails";
import NewProject from "./pages/NewProject";
import EngineerRequests from "./pages/EngineerRequests";
import EngineerRequestDetails from "./pages/EngineerRequestDetails";
import ForgotPassword from "./pages/ForgotPassword";
import DashboardLayout from "./components/dashboard/DashboardLayout";
import EngineerLayout from "./components/engineer/EngineerLayout";
import DashboardPlaceholder from "./components/dashboard/DashboardPlaceholder";
import ProtectedRoute from "./components/dashboard/ProtectedRoute";
import { ENGINEER_WORKSPACE_ROLES, USER_WORKSPACE_ROLES } from "./services/auth";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Splash />} />
        <Route path="/home" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/user-signup" element={<UserSignup />} />
        <Route
          element={
            <ProtectedRoute allowedRoles={USER_WORKSPACE_ROLES}>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/user-dashboard" element={<UserDashboard />} />
          <Route path="/user" element={<Navigate to="/user/projects" replace />} />
          <Route path="/user/projects" element={<UserProjects />} />
          <Route path="/user/ai-assistant" element={<UserAIAssistant />} />
          <Route path="/user/projects/new" element={<NewProject />} />
          <Route path="/user/projects/:projectId" element={<ProjectDetails />} />
          <Route
            path="/user-dashboard/projects"
            element={<Navigate to="/user/projects" replace />}
          />
          <Route
            path="/user-dashboard/projects/new"
            element={<Navigate to="/user/projects/new" replace />}
          />
          <Route
            path="/user-dashboard/assistant"
            element={<Navigate to="/user/ai-assistant" replace />}
          />
          <Route path="/user-dashboard/settings" element={<UserSettings />} />
          <Route
            path="/user-dashboard/new-analysis"
            element={
              <DashboardPlaceholder
                title="New Analysis"
                description="Prepare a new transformer engineering analysis."
                icon="cube"
              />
            }
          />
          <Route
            path="/user-dashboard/activities"
            element={
              <DashboardPlaceholder
                title="Recent Activities"
                description="Review the latest workspace activity."
                icon="clock"
              />
            }
          />
        </Route>

        {/* Dedicated Engineer Workbench Layout */}
        <Route
          element={
            <ProtectedRoute allowedRoles={ENGINEER_WORKSPACE_ROLES}>
              <EngineerLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/engineer" element={<Navigate to="/engineer/requests" replace />} />
          <Route path="/engineer/requests" element={<EngineerRequests />} />
          <Route path="/engineer/requests/:projectId" element={<EngineerRequestDetails />} />
          <Route path="/engineer/settings" element={<UserSettings />} />
        </Route>

        <Route path="/forgot-password" element={<ForgotPassword />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
