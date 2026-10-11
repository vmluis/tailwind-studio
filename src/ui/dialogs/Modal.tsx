/** Modal shell used by all dialogs. */

import type { ReactNode } from "react";
import { useEffect, useRef } from "react";

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div className="tw-modal-backdrop" onPointerDown={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}>
      <div
        className={`tw-modal${wide ? " is-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
      >
        <header className="tw-modal-head">
          <h2>{title}</h2>
          <button className="tw-icon-button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="tw-modal-body">{children}</div>
        {footer ? <footer className="tw-modal-foot">{footer}</footer> : null}
      </div>
    </div>
  );
}
