import { useEffect, useState } from "react";
import Living3DBackground from "./Living3DBackground";

const TILT_SELECTOR = [
  ".service-card",
  ".feature",
  ".about-stats > div",
  ".about-image",
  ".contact-form",
  ".login-capability-card",
  ".auth-form-container",
  ".dashboard-stat-card",
  ".dashboard-panel",
  ".dashboard-sidebar-user",
  ".assistant-welcome-card",
  ".assistant-summary-card",
  ".assistant-suggestion-card",
  ".assistant-context-card",
  ".assistant-recent-card",
  ".settings-card",
  ".settings-menu-card",
  ".new-project-step",
  ".new-project-placeholder",
  ".projects-stat-card",
  ".projects-table-card",
  ".projects-toolbar-card",
  ".project-workspace-card",
  ".requirement-card",
  ".fly-3d-card",
].join(", ");

const THEME_KEY = "swedec.3d.theme";
const MOTION_KEY = "swedec.3d.motion";

function getInitialTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || "dark";
  } catch {
    return "dark";
  }
}

function getInitialMotion() {
  try {
    const saved = localStorage.getItem(MOTION_KEY);
    if (saved !== null) return saved === "on";
  } catch {
    // ignore storage failures
  }
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Scene3DRuntime() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [motionEnabled, setMotionEnabled] = useState(getInitialMotion);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.motion = motionEnabled ? "on" : "off";
    try {
      localStorage.setItem(MOTION_KEY, motionEnabled ? "on" : "off");
    } catch {
      // ignore
    }
  }, [motionEnabled]);

  // Global smooth 3D card tilt + dynamic cursor glare across ALL pages
  useEffect(() => {
    if (!motionEnabled) return undefined;
    if (!window.matchMedia("(pointer: fine)").matches) return undefined;

    let activeEl = null;
    let rafId = 0;

    const resetElement = (el) => {
      if (!el) return;
      el.classList.remove("is-tilting-3d");
      el.style.removeProperty("--tilt-rx");
      el.style.removeProperty("--tilt-ry");
      el.style.removeProperty("--glare-x");
      el.style.removeProperty("--glare-y");
    };

    const handlePointerMove = (event) => {
      const target = event.target?.closest?.(TILT_SELECTOR) || null;
      if (activeEl && activeEl !== target) {
        resetElement(activeEl);
      }
      activeEl = target;
      if (!target) return;

      const clientX = event.clientX;
      const clientY = event.clientY;
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        // Avoid extreme tilt on very tall/wide full-page containers
        const maxAngle = rect.width > 680 || rect.height > 540 ? 3.2 : 8.5;
        const nx = (clientX - rect.left) / rect.width;
        const ny = (clientY - rect.top) / rect.height;
        const rx = (0.5 - ny) * maxAngle * 2;
        const ry = (nx - 0.5) * maxAngle * 2;

        target.classList.add("is-tilting-3d");
        target.style.setProperty("--tilt-rx", `${rx.toFixed(2)}deg`);
        target.style.setProperty("--tilt-ry", `${ry.toFixed(2)}deg`);
        target.style.setProperty("--glare-x", `${(nx * 100).toFixed(1)}%`);
        target.style.setProperty("--glare-y", `${(ny * 100).toFixed(1)}%`);
      });
    };

    const handlePointerOut = (event) => {
      if (!event.relatedTarget && activeEl) {
        resetElement(activeEl);
        activeEl = null;
      }
    };

    document.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("mouseout", handlePointerOut);

    return () => {
      window.cancelAnimationFrame(rafId);
      resetElement(activeEl);
      document.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("mouseout", handlePointerOut);
    };
  }, [motionEnabled]);

  return (
    <>
      <Living3DBackground motionEnabled={motionEnabled} theme={theme} />

      <div className="swedec-3d-dock" role="region" aria-label="3D Environment Controls">
        <button
          type="button"
          className="swedec-3d-dock-btn"
          onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
          title="Switch between Cyber Dark 3D and Light Holo 3D"
        >
          <span className="dock-dot" />
          {theme === "dark" ? "Cyber 3D" : "Holo Light"}
        </button>
        <button
          type="button"
          className={`swedec-3d-dock-btn${motionEnabled ? " is-on" : ""}`}
          onClick={() => setMotionEnabled((prev) => !prev)}
          title="Toggle 3D animations and interactive tilt"
        >
          {motionEnabled ? "3D FX: ON" : "3D FX: OFF"}
        </button>
      </div>
    </>
  );
}

export default Scene3DRuntime;
