import { useEffect, useRef } from "react";
import { CheckIcon } from "./AuthIcons";
import "./SuccessModal.css";

function SuccessModal({
  open,
  title,
  message,
  eyebrow = "Frontend confirmation",
  buttonLabel = "Got It",
  onClose,
  onConfirm,
}) {
  const modalRef = useRef(null);
  const confirmButtonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    confirmButtonRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key !== "Tab" || !modalRef.current) return;

      const focusableElements = modalRef.current.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement?.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="success-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={modalRef}
        className="success-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="success-modal-title"
        aria-describedby="success-modal-message"
      >
        <button
          type="button"
          className="success-modal-close"
          onClick={onClose}
          aria-label="Close confirmation"
        >
          ×
        </button>
        <span className="success-modal-check">
          <CheckIcon />
        </span>
        <p className="success-modal-eyebrow">{eyebrow}</p>
        <h2 id="success-modal-title">{title}</h2>
        <p id="success-modal-message">{message}</p>
        <button
          ref={confirmButtonRef}
          type="button"
          className="success-modal-button"
          onClick={onConfirm || onClose}
        >
          {buttonLabel}
        </button>
      </section>
    </div>
  );
}

export default SuccessModal;
