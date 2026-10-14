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
  // El cierre por Escape usa siempre la última versión del callback sin
  // re-suscribir el listener (y sin re-ejecutar el efecto de foco).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Foco SOLO al abrir. Antes este efecto dependía de `onClose` (identidad nueva
  // en cada render), así que cada tecla en un input vinculado al store
  // re-ejecutaba el efecto y devolvía el foco al diálogo: el usuario perdía el
  // foco tras una sola letra.
  useEffect(() => {
    ref.current?.focus();
  }, []);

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
