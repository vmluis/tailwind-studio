/** Inline SVG icons (stroke-based, 16px grid). */

import type { ReactNode } from "react";

const base = {
  width: 16,
  height: 16,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export const Icons = {
  Search: () => (
    <svg {...base} aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </svg>
  ),
  Chevron: ({ open }: { open: boolean }) => (
    <svg {...base} style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform 120ms" }} aria-hidden="true">
      <path d="M6 4l4 4-4 4" />
    </svg>
  ),
  Copy: () => (
    <svg {...base} aria-hidden="true">
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M10.5 5.5v-2a1.5 1.5 0 00-1.5-1.5H4a1.5 1.5 0 00-1.5 1.5v5A1.5 1.5 0 004 10.5h1.5" />
    </svg>
  ),
  Trash: () => (
    <svg {...base} aria-hidden="true">
      <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5" />
    </svg>
  ),
  X: () => (
    <svg {...base} aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  ),
  Pin: ({ active }: { active: boolean }) => (
    <svg {...base} opacity={active ? 1 : 0.35} aria-hidden="true">
      <path d="M8 10v4M5 3h6l-1 4 2 2H4l2-2-1-4z" />
    </svg>
  ),
  Cursor: () => (
    <svg {...base} width={20} height={20} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 3l10 5-4.5 1.5L8 14 4 3z" />
    </svg>
  ),
  Pencil: () => (
    <svg {...base} aria-hidden="true">
      <path d="M11.5 2.5l2 2L5 13H3v-2l8.5-8.5z" />
      <path d="M12.5 4.5l2 2" />
    </svg>
  ),
  ArrowUp: () => (
    <svg {...base} aria-hidden="true">
      <path d="M8 13V3M4.5 6.5L8 3l3.5 3.5" />
    </svg>
  ),
  ArrowDown: () => (
    <svg {...base} aria-hidden="true">
      <path d="M8 3v10M4.5 9.5L8 13l3.5-3.5" />
    </svg>
  ),
  Plus: () => (
    <svg {...base} aria-hidden="true">
      <path d="M8 3v10M3 8h10" />
    </svg>
  ),
  Undo: () => (
    <svg {...base} aria-hidden="true">
      <path d="M3 8h6a3 3 0 110 6H6" />
      <path d="M5.5 5.5L3 8l2.5 2.5" />
    </svg>
  ),
  Redo: () => (
    <svg {...base} aria-hidden="true">
      <path d="M13 8H7a3 3 0 100 6h3" />
      <path d="M10.5 5.5L13 8l-2.5 2.5" />
    </svg>
  ),
  Desktop: () => (
    <svg {...base} aria-hidden="true">
      <rect x="2" y="3" width="12" height="8" rx="1" />
      <path d="M6 13.5h4" />
    </svg>
  ),
  Tablet: () => (
    <svg {...base} aria-hidden="true">
      <rect x="4" y="2" width="8" height="12" rx="1" />
      <path d="M7.5 12.5h1" />
    </svg>
  ),
  Mobile: () => (
    <svg {...base} aria-hidden="true">
      <rect x="5.5" y="2" width="5" height="12" rx="1" />
      <path d="M7.5 12.5h1" />
    </svg>
  ),
  Sun: () => (
    <svg {...base} aria-hidden="true">
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M12.6 3.4l-1 1M4.4 11.6l-1 1" />
    </svg>
  ),
  Moon: () => (
    <svg {...base} aria-hidden="true">
      <path d="M13 9.5A5.5 5.5 0 016.5 3a5.5 5.5 0 106.5 6.5z" />
    </svg>
  ),
  Folder: () => (
    <svg {...base} aria-hidden="true">
      <path d="M2 4.5A1.5 1.5 0 013.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0114 6v6a1.5 1.5 0 01-1.5 1.5h-9A1.5 1.5 0 012 12V4.5z" />
    </svg>
  ),
  Save: () => (
    <svg {...base} aria-hidden="true">
      <path d="M3 3h8l2 2v8H3V3z" />
      <path d="M5.5 3v3h5V3M5.5 13V9.5h5V13" />
    </svg>
  ),
  Export: () => (
    <svg {...base} aria-hidden="true">
      <path d="M8 2v8M5 5l3-3 3 3" />
      <path d="M3 9v3.5A1.5 1.5 0 004.5 14h7a1.5 1.5 0 001.5-1.5V9" />
    </svg>
  ),
  Import: () => (
    <svg {...base} aria-hidden="true">
      <path d="M8 10V2M5 5l3 3 3-3" />
      <path d="M3 9v3.5A1.5 1.5 0 004.5 14h7a1.5 1.5 0 001.5-1.5V9" />
    </svg>
  ),
  Settings: () => (
    <svg {...base} aria-hidden="true">
      <circle cx="8" cy="8" r="2" />
      <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4" />
    </svg>
  ),
  Image: () => (
    <svg {...base} aria-hidden="true">
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <circle cx="5.5" cy="6" r="1" />
      <path d="M3 12l3.5-3.5 2.5 2.5L12 8l2 2" />
    </svg>
  ),
  Eye: () => (
    <svg {...base} aria-hidden="true">
      <path d="M1.5 8S3.5 4 8 4s6.5 4 6.5 4-2 4-6.5 4S1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="1.8" />
    </svg>
  ),
};

export function Icon({ name, size = 16 }: { name: keyof typeof Icons; size?: number }): ReactNode {
  const Cmp = Icons[name] as unknown as () => ReactNode;
  return (
    <span style={{ display: "inline-flex", width: size, height: size }}>
      <Cmp />
    </span>
  );
}
