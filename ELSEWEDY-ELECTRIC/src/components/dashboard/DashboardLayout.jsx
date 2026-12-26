import { useCallback, useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import {
  fetchCurrentUserApi,
  fetchOverviewApi,
  fetchProjectsApi,
  updateProfileApi,
} from "../../services/api";
import { getStoredUser, updateStoredUser } from "../../services/auth";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import "./Dashboard.css";

function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [user, setUser] = useState(() => getStoredUser());
  const [projects, setProjects] = useState([]);
  const [overview, setOverview] = useState(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [workspaceError, setWorkspaceError] = useState("");

  const loadWorkspaceData = useCallback(async () => {
    const [meRes, projRes, overviewRes] = await Promise.all([
      fetchCurrentUserApi(),
      fetchProjectsApi(),
      fetchOverviewApi(),
    ]);
    return {
      user: updateStoredUser(meRes.user),
      projects: projRes.projects || [],
      overview: overviewRes || null,
    };
  }, []);

  const refreshWorkspace = useCallback(async () => {
    setWorkspaceError("");
    try {
      const data = await loadWorkspaceData();
      setUser(data.user);
      setProjects(data.projects);
      setOverview(data.overview);
    } catch (err) {
      setWorkspaceError(err.message || "Failed to load workspace data.");
    } finally {
      setLoadingWorkspace(false);
    }
  }, [loadWorkspaceData]);

  useEffect(() => {
    let cancelled = false;
    loadWorkspaceData()
      .then((data) => {
        if (cancelled) return;
        setUser(data.user);
        setProjects(data.projects);
        setOverview(data.overview);
        setWorkspaceError("");
      })
      .catch((err) => {
        if (cancelled) return;
        setWorkspaceError(err.message || "Failed to load workspace data.");
      })
      .finally(() => {
        if (!cancelled) setLoadingWorkspace(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadWorkspaceData]);

  const upsertProject = useCallback((project) => {
    if (!project) return;
    setProjects((current) => {
      const exists = current.some((p) => p.id === project.id);
      if (exists) {
        return current.map((p) => (p.id === project.id ? project : p));
      }
      return [project, ...current];
    });
    fetchOverviewApi()
      .then((overviewRes) => setOverview(overviewRes))
      .catch(() => {});
  }, []);

  const removeProject = useCallback((projectId) => {
    setProjects((current) => current.filter((p) => p.id !== projectId));
    fetchOverviewApi()
      .then((overviewRes) => setOverview(overviewRes))
      .catch(() => {});
  }, []);

  const handleUpdateUser = async (updates) => {
    const response = await updateProfileApi({
      full_name: updates.name || updates.full_name,
      email: updates.email,
      phone: updates.phone || "",
      department: updates.department || "",
      engineering_license_id: updates.engineeringLicenseId || "",
    });
    const nextUser = updateStoredUser(response.user);
    setUser(nextUser);
    return nextUser;
  };

  return (
    <div className="dashboard-shell is-dark-workspace">
      <Sidebar
        user={user}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        darkMode
        projects={projects}
      />

      {sidebarOpen && (
        <button
          type="button"
          className="dashboard-sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation"
        />
      )}

      <div className="dashboard-main">
        <Topbar
          user={user}
          notifications={overview?.notifications || []}
          onMenu={() => setSidebarOpen(true)}
          darkMode
        />
        <main className="dashboard-content">
          {workspaceError && (
            <div
              role="alert"
              style={{
                marginBottom: "16px",
                padding: "12px 16px",
                borderRadius: "8px",
                border: "1px solid rgba(239,68,68,0.35)",
                background: "rgba(239,68,68,0.12)",
                color: "#fca5a5",
                fontSize: "12.5px",
              }}
            >
              {workspaceError}
            </div>
          )}
          <Outlet
            context={{
              user,
              updateUser: handleUpdateUser,
              projects,
              overview,
              loadingWorkspace,
              refreshWorkspace,
              upsertProject,
              removeProject,
            }}
          />
        </main>
      </div>
    </div>
  );
}

export default DashboardLayout;
