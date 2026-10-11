/**
 * Undo/redo history for editor documents.
 *
 * Snapshots the project document (structured clone) per transaction.
 * Continuous operations (typing, dragging) are coalesced when they share a
 * `coalesceKey` and happen within a short window, so intermediate states
 * never pollute the undo stack.
 */

export interface HistorySnapshot<T> {
  label: string;
  state: T;
}

const COALESCE_WINDOW_MS = 700;

export class History<T> {
  private past: HistorySnapshot<T>[] = [];
  private future: HistorySnapshot<T>[] = [];
  private beforeSnapshot: T | null = null;
  private activeLabel: string | null = null;
  private activeKey: string | null = null;
  private lastCommittedKey: string | null = null;
  private lastCommittedAt = 0;

  constructor(
    private readonly owner: () => T,
    private readonly limit = 200,
  ) {}

  /** Begins a transaction: captures the current state as the undo point. */
  begin(label: string, coalesceKey?: string): void {
    if (this.activeLabel !== null) return;
    if (
      coalesceKey &&
      this.lastCommittedKey === coalesceKey &&
      Date.now() - this.lastCommittedAt < COALESCE_WINDOW_MS
    ) {
      // Coalesce into the previous undo point: no new snapshot is taken and
      // the mutation still runs, but undo returns to the pre-sequence state.
      return;
    }
    this.beforeSnapshot = this.clone(this.owner());
    this.activeLabel = label;
    this.activeKey = coalesceKey ?? null;
  }

  /** Commits the active transaction: pushes the undo point onto the stack. */
  commit(): void {
    if (this.activeLabel === null || this.beforeSnapshot === null) return;
    // Skip no-op transactions (nothing actually changed).
    if (JSON.stringify(this.owner()) === JSON.stringify(this.beforeSnapshot)) {
      this.activeLabel = null;
      this.beforeSnapshot = null;
      this.activeKey = null;
      return;
    }
    this.past.push({ label: this.activeLabel, state: this.beforeSnapshot });
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
    this.lastCommittedKey = this.activeKey;
    this.lastCommittedAt = Date.now();
    this.activeLabel = null;
    this.beforeSnapshot = null;
    this.activeKey = null;
  }

  /** Runs `mutation` as one undoable transaction. */
  transact(label: string, mutation: () => void, coalesceKey?: string): void {
    this.begin(label, coalesceKey);
    mutation();
    this.commit();
  }

  /** Abandons the active transaction without recording undo state. */
  cancel(): void {
    this.activeLabel = null;
    this.beforeSnapshot = null;
    this.activeKey = null;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get undoLabel(): string | null {
    return this.past.length > 0 ? this.past[this.past.length - 1]!.label : null;
  }

  get redoLabel(): string | null {
    return this.future.length > 0 ? this.future[0]!.label : null;
  }

  /** Returns the snapshot to undo into (or null). */
  undo(current: T): HistorySnapshot<T> | null {
    const previous = this.past.pop();
    if (!previous) return null;
    this.future.unshift({ label: previous.label, state: this.clone(current) });
    return previous;
  }

  /** Returns the snapshot to redo into (or null). */
  redo(current: T): HistorySnapshot<T> | null {
    const next = this.future.shift();
    if (!next) return null;
    this.past.push({ label: next.label, state: this.clone(current) });
    return next;
  }

  clear(): void {
    this.past = [];
    this.future = [];
    this.activeLabel = null;
    this.beforeSnapshot = null;
    this.activeKey = null;
    this.lastCommittedKey = null;
    this.lastCommittedAt = 0;
  }

  private clone(value: T): T {
    return structuredClone(value);
  }
}
