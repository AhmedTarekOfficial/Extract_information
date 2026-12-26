import { useEffect } from "react";
import DashboardIcon from "./DashboardIcons";
import "./DashboardModal.css";

function DashboardModal({ open = true, title, onClose, children, wide = false }) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="dashboard-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <section
        className={`dashboard-modal${wide ? " is-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dashboard-modal-title"
      >
        <header className="dashboard-modal-header">
          <h2 id="dashboard-modal-title">{title}</h2>
          <button type="button" onClick={() => onClose?.()} aria-label="Close dialog">
            <DashboardIcon name="close" size={18} />
          </button>
        </header>
        <div className="dashboard-modal-content">{children}</div>
      </section>
    </div>
  );
}

export default DashboardModal;
