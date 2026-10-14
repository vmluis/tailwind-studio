/**
 * Diálogos genéricos in-app: confirmación y petición de texto.
 *
 * Por qué existen: los diálogos JavaScript nativos (`window.confirm`,
 * `window.prompt`) NO se muestran en el webview de Tauri (WKWebView no
 * implementa los paneles JS de WKUIDelegate), de modo que en la app
 * empaquetada esas llamadas devuelven inmediatamente sin mostrar nada y las
 * acciones quedaban «muertas». Estos componentes dan el mismo comportamiento
 * en el navegador de desarrollo y en la app empaquetada, con el estilo del
 * proyecto y cierre por Escape/backdrop.
 */

import { useEffect, useState } from "react";
import { useStore } from "../../state/store";
import { Modal } from "./Modal";
import { Field } from "../controls";

/** Diálogo de confirmación (Sí/No) controlado por `confirmRequest`. */
export function ConfirmDialog() {
  const req = useStore((s) => s.confirmRequest);
  const dismiss = useStore((s) => s.dismissRequests);
  if (!req) return null;
  const accept = (): void => {
    dismiss();
    req.onConfirm();
  };
  return (
    <Modal
      title={req.title}
      onClose={dismiss}
      footer={
        <>
          <div className="tw-dialog-status" />
          <button className="tw-button tw-button-ghost" onClick={dismiss}>
            {req.cancelLabel ?? "Cancel"}
          </button>
          <button
            className={`tw-button${req.danger ? " tw-button-danger" : " tw-button-primary"}`}
            onClick={accept}
          >
            {req.confirmLabel ?? "Confirm"}
          </button>
        </>
      }
    >
      <p className="tw-dialog-hint">{req.message}</p>
    </Modal>
  );
}

/** Diálogo de petición de texto controlado por `promptRequest`. */
export function PromptDialog() {
  const req = useStore((s) => s.promptRequest);
  const dismiss = useStore((s) => s.dismissRequests);
  const [value, setValue] = useState(req?.defaultValue ?? "");
  // El diálogo se reutiliza para distintas peticiones: resincronizar el borrador
  // cuando cambia la petición activa (y seleccionar el texto por defecto).
  const [activeReq, setActiveReq] = useState(req);
  useEffect(() => {
    if (req && req !== activeReq) {
      setActiveReq(req);
      setValue(req.defaultValue ?? "");
    }
    if (!req && activeReq) setActiveReq(null);
  }, [req, activeReq]);

  if (!req) return null;

  const accept = (): void => {
    const trimmed = value.trim();
    dismiss();
    req.onAccept(trimmed);
  };
  return (
    <Modal
      title={req.title}
      onClose={dismiss}
      footer={
        <>
          <div className="tw-dialog-status" />
          <button className="tw-button tw-button-ghost" onClick={dismiss}>
            {req.cancelLabel ?? "Cancel"}
          </button>
          <button
            className="tw-button tw-button-primary"
            onClick={accept}
            disabled={!req.allowEmpty && value.trim().length === 0}
          >
            {req.confirmLabel ?? "Create"}
          </button>
        </>
      }
    >
      {req.message ? <p className="tw-dialog-hint">{req.message}</p> : null}
      <Field label="Name">
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <input
          className="tw-input"
          autoFocus
          value={value}
          placeholder={req.placeholder}
          aria-label={req.title}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter" && (req.allowEmpty || value.trim().length > 0)) accept();
          }}
        />
      </Field>
    </Modal>
  );
}
