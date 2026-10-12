/**
 * Drag bus — lets the component library and outline start drag operations
 * that the canvas picks up (pointer coordinates are tracked by the canvas).
 */

import { useSyncExternalStore } from "react";

export interface LibraryDrag {
  componentId: string;
  /** "builtin" = library component; "user" = project component; "outline" = outline row. */
  kind: "builtin" | "user" | "outline";
}

let current: LibraryDrag | null = null;
const listeners = new Set<() => void>();

export const dragBus = {
  start(componentId: string, kind: "builtin" | "user" | "outline" = "builtin"): void {
    current = { componentId, kind };
    listeners.forEach((l) => l());
  },
  stop(): void {
    current = null;
    listeners.forEach((l) => l());
  },
  get(): LibraryDrag | null {
    return current;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** Hook: the current library drag (null when not dragging). */
export function useLibraryDrag(): LibraryDrag | null {
  return useSyncExternalStore(
    (listener) => dragBus.subscribe(listener),
    () => dragBus.get(),
    () => null,
  );
}
