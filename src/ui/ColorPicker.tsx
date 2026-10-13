/** Color picker popover — native color well, hex field and palette swatches. */

import { useEffect, useRef, useState } from "react";
import { DEFAULT_PALETTE, swatchColor } from "../core/colors";
import { Icons } from "./icons";

const PRESETS = [
  "#0ea5e9", "#3b82f6", "#6366f1", "#8b5cf6", "#ec4899", "#ef4444",
  "#f97316", "#f59e0b", "#22c55e", "#14b8a6", "#64748b", "#111827",
];

export function ColorPicker({
  value,
  onChange,
  title = "Pick a color",
}: {
  value: string;
  onChange: (value: string) => void;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(value);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => setHex(value), [value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const commitHex = (next: string): void => {
    setHex(next);
    const trimmed = next.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
      onChange(trimmed);
    }
  };

  const nativeValue = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#000000";

  return (
    <div className="tw-colorpicker" ref={ref}>
      <button
        type="button"
        className="tw-colorpicker-trigger"
        onClick={() => setOpen(!open)}
        title={title}
        aria-label={title}
      >
        <span className="tw-colorpicker-swatch" style={{ background: hex || "#888888" }} />
        <span className="tw-colorpicker-hex">{hex || "—"}</span>
      </button>
      {open ? (
        <div className="tw-colorpicker-pop" role="dialog" aria-label={title}>
          <div className="tw-colorpicker-native">
            <input
              type="color"
              value={nativeValue}
              onChange={(e) => commitHex(e.target.value)}
              aria-label="Color well"
            />
            <input
              className="tw-input tw-colorpicker-hexfield"
              value={hex}
              onChange={(e) => commitHex(e.target.value)}
              placeholder="#3b82f6"
              onKeyDown={(e) => e.stopPropagation()}
            />
          </div>
          <div className="tw-colorpicker-presets">
            {PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                className={`tw-swatch${hex.toLowerCase() === c ? " is-active" : ""}`}
                style={{ background: c }}
                title={c}
                onClick={() => commitHex(c)}
              />
            ))}
          </div>
          <div className="tw-colorpicker-palette">
            {DEFAULT_PALETTE.filter((c) => c.group !== "base").map((c) => (
              <button
                key={c.name}
                type="button"
                className={`tw-swatch${hex === c.value ? " is-active" : ""}`}
                style={{ background: swatchColor(c.value) }}
                title={c.name}
                onClick={() => commitHex(swatchColor(c.value))}
              />
            ))}
          </div>
          <div className="tw-colorpicker-actions">
            <Icons.X />
            <button type="button" className="tw-button tw-button-ghost" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Spacing value picker: number + unit select. */
export function SpacingPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const parsed = /^(-?[\d.]+)(.*)$/.exec(value.trim());
  const num = parsed ? parsed[1]! : "2.5";
  const unit = parsed && parsed[2] ? parsed[2]! : "rem";
  return (
    <div className="tw-spacingpicker">
      <input
        className="tw-input tw-spacingpicker-num"
        type="number"
        step="0.05"
        value={num}
        onChange={(e) => onChange(`${e.target.value}${unit}`)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <select
        className="tw-select"
        value={unit}
        onChange={(e) => onChange(`${num}${e.target.value}`)}
      >
        <option value="rem">rem</option>
        <option value="px">px</option>
        <option value="em">em</option>
        <option value="%">%</option>
      </select>
    </div>
  );
}
