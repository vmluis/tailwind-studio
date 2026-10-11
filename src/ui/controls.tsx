/**
 * Shared UI primitives — app-chrome styled with the Tailwind Studio design
 * system (dense, macOS-like). All visuals come from CSS classes defined in
 * styles.css so the design language stays consistent.
 */

import type { ReactNode, ChangeEvent } from "react";

export function Field({ label, children, hint, htmlFor }: { label: string; children: ReactNode; hint?: string; htmlFor?: string }) {
  return (
    <label className="tw-field" htmlFor={htmlFor}>
      <span className="tw-field-label">{label}</span>
      {children}
      {hint ? <span className="tw-field-hint">{hint}</span> : null}
    </label>
  );
}

export function Select({
  value,
  onChange,
  options,
  id,
  allowEmpty,
  emptyLabel = "—",
}: {
  value: string | null;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  id?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
}) {
  return (
    <select
      id={id}
      className="tw-select"
      value={value ?? ""}
      onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
    >
      {allowEmpty || value === null ? <option value="">{emptyLabel}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function NumberInput({
  value,
  onChange,
  onCommit,
  min,
  max,
  step,
  placeholder,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  onCommit?: () => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  id?: string;
}) {
  return (
    <input
      id={id}
      className="tw-input"
      type="text"
      inputMode="decimal"
      value={value}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => onCommit?.()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
        e.stopPropagation();
      }}
    />
  );
}

export function TextInput({
  value,
  onChange,
  onCommit,
  placeholder,
  id,
  multiline,
  rows = 3,
}: {
  value: string;
  onChange: (value: string) => void;
  onCommit?: () => void;
  placeholder?: string;
  id?: string;
  multiline?: boolean;
  rows?: number;
}) {
  if (multiline) {
    return (
      <textarea
        id={id}
        className="tw-input tw-textarea"
        value={value}
        rows={rows}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => onCommit?.()}
        onKeyDown={(e) => e.stopPropagation()}
      />
    );
  }
  return (
    <input
      id={id}
      className="tw-input"
      type="text"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => onCommit?.()}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        e.stopPropagation();
      }}
    />
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  id?: string;
}) {
  return (
    <label className="tw-toggle" htmlFor={id}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <span className="tw-toggle-track" aria-hidden="true">
        <span className="tw-toggle-thumb" />
      </span>
      <span className="tw-toggle-label">{label}</span>
    </label>
  );
}

export function IconButton({
  onClick,
  title,
  children,
  active,
  disabled,
}: {
  onClick: () => void;
  title: string;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`tw-icon-button${active ? " is-active" : ""}`}
      onClick={onClick}
      title={title}
      aria-label={title}
      disabled={disabled}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; title?: string }[];
}) {
  return (
    <div className="tw-segmented" role="group">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title ?? o.label}
          className={`tw-segmented-item${value === o.value ? " is-active" : ""}`}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({
  value,
  onChange,
  onCommit,
  min,
  max,
  step,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
  min: number;
  max: number;
  step: number;
  label: string;
}) {
  return (
    <input
      className="tw-slider"
      type="range"
      value={value}
      min={min}
      max={max}
      step={step}
      aria-label={label}
      onChange={(e) => onChange(Number(e.target.value))}
      onMouseUp={() => onCommit?.()}
      onKeyUp={() => onCommit?.()}
    />
  );
}

/** Collapsible inspector section. */
export function Section({
  title,
  children,
  defaultOpen = true,
  right,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
  right?: ReactNode;
}) {
  return (
    <details className="tw-section" open={defaultOpen}>
      <summary className="tw-section-summary">
        <span>{title}</span>
        {right}
      </summary>
      <div className="tw-section-body">{children}</div>
    </details>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="tw-empty">
      <div className="tw-empty-title">{title}</div>
      {hint ? <div className="tw-empty-hint">{hint}</div> : null}
    </div>
  );
}
