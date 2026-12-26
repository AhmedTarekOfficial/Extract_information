import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { updateUserWithApi } from "../../services/api";
import { getDemoSession, updateDemoUserProfile } from "../../services/demoAuth";
import { getMockProjects } from "../../services/projectData";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import "./Dashboard.css";

const TAB_ORDER = [
  "/user-dashboard",
  "/user/projects",
  "/user/ai-assistant",
  "/user-dashboard/settings",
  "/user-dashboard/new-analysis",
  "/user-dashboard/activities",
];

function getTabIndex(pathname) {
  if (pathname.includes("/requirements")) return 1.5;
  if (pathname.startsWith("/user/projects")) return 1;
  const exact = TAB_ORDER.findIndex((path) => pathname === path || pathname.startsWith(`${path}/`));
  return exact >= 0 ? exact : 0;
}

function DashboardLayout() {
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [user, setUser] = useState(() => getDemoSession());
  const [projects, setProjects] = useState(getMockProjects);
  const [transitionDir, setTransitionDir] = useState("forward");
  const prevPathRef = useRef(location.pathname);

  useEffect(() => {
    const prev = prevPathRef.current;
    const next = location.pathname;
    if (prev !== next) {
      const prevIdx = getTabIndex(prev);
      const nextIdx = getTabIndex(next);
      setTransitionDir(nextIdx >= prevIdx ? "forward" : "back");
      prevPathRef.current = next;
    }
  }, [location.pathname]);

  const updateProject = (projectId, updater) => {
    setProjects((currentProjects) =>
      currentProjects.map((project) => {
        if (project.id !== projectId) return project;
        return typeof updater === "function" ? updater(project) : { ...project, ...updater };
      }),
    );
  };

  const handleUpdateUser = async (updates) => {
    if (typeof user?.id === "number") {
      await updateUserWithApi(user.id, {
        full_name: updates.name,
        email: updates.email,
      });
    }
    const nextUser = updateDemoUserProfile(updates);
    if (nextUser) setUser(nextUser);
    return nextUser;
  };

  return (
    <div className="dashboard-shell">
      <Sidebar user={user} open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {sidebarOpen && (
        <button
          type="button"
          className="dashboard-sidebar-overlay"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation"
        />
      )}

      <div className="dashboard-main">
        <Topbar user={user} onMenu={() => setSidebarOpen(true)} />
        <main className="dashboard-content">
          <div
            key={location.pathname}
            className={`page-3d-stage dashboard-tab-stage is-${transitionDir}`}
          >
            <Outlet
              context={{ user, updateUser: handleUpdateUser, projects, updateProject }}
            />
          </div>
        </main>
      </div>
    </div>
  );
}

export default DashboardLayout;
