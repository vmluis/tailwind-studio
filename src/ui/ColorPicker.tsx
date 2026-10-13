/** Inline color/spacing pickers for the Tokens panel (no popover). */

import { useState } from "react";
import { DEFAULT_PALETTE, swatchColor } from "../core/colors";
import { Icons } from "./icons";

const PRESETS = [
  "#0ea5e9", "#3b82f6", "#6366f1", "#8b5cf6", "#ec4899", "#ef4444",
  "#f97316", "#f59e0b", "#22c55e", "#14b8a6", "#64748b", "#111827",
];

/**
 * Inline color editor: native color well + hex field + collapsible palette,
 * rendered inside the panel column (not as a floating popup).
 */
export function ColorPicker({
  value,
  onChange,
  collapsible = false,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Collapsible hides the palette behind a toggle (saves column space). */
  collapsible?: boolean;
}) {
  const [showPalette, setShowPalette] = useState(false);
  const [hex, setHex] = useState(value);
  const nativeValue = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#000000";

  const commit = (next: string): void => {
    setHex(next);
    const trimmed = next.trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) onChange(trimmed);
  };

  return (
    <div className="tw-cp">
      <div className="tw-cp-row">
        <input
          type="color"
          className="tw-cp-well"
          value={nativeValue}
          onChange={(e) => commit(e.target.value)}
          aria-label="Color well"
        />
        <input
          className="tw-input tw-cp-hex"
          value={hex}
          onChange={(e) => commit(e.target.value)}
          placeholder="#3b82f6"
          onKeyDown={(e) => e.stopPropagation()}
        />
        {collapsible ? (
          <button
            type="button"
            className={`tw-icon-button${showPalette ? " is-active" : ""}`}
            onClick={() => setShowPalette(!showPalette)}
            title={showPalette ? "Hide palette" : "Show palette"}
            aria-label={showPalette ? "Hide palette" : "Show palette"}
          >
            <Icons.Chevron open={showPalette} />
          </button>
        ) : null}
      </div>
      {(!collapsible || showPalette) && (
        <div className="tw-cp-palette">
          {PRESETS.map((c) => (
            <button
              key={c}
              type="button"
              className={`tw-swatch${hex.toLowerCase() === c ? " is-active" : ""}`}
              style={{ background: c }}
              title={c}
              onClick={() => commit(c)}
            />
          ))}
          {DEFAULT_PALETTE.filter((c) => c.group !== "base").map((c) => (
            <button
              key={c.name}
              type="button"
              className={`tw-swatch${hex === c.value ? " is-active" : ""}`}
              style={{ background: swatchColor(c.value) }}
              title={c.name}
              onClick={() => commit(swatchColor(c.value))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Inline spacing editor: number + unit select. */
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
    <div className="tw-sp">
      <input
        className="tw-input tw-sp-num"
        type="number"
        step="0.05"
        value={num}
        onChange={(e) => onChange(`${e.target.value}${unit}`)}
        onKeyDown={(e) => e.stopPropagation()}
        aria-label="Spacing value"
      />
      <select
        className="tw-select"
        value={unit}
        onChange={(e) => onChange(`${num}${e.target.value}`)}
        aria-label="Spacing unit"
      >
        <option value="rem">rem</option>
        <option value="px">px</option>
        <option value="em">em</option>
        <option value="%">%</option>
      </select>
    </div>
  );
}
