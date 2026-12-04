// ============================================================
// EditKit — Snapshot history stack
// ============================================================

import type { HistoryEntry } from '../types';

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
}

/**
 * Fixed-depth undo/redo stack. Entries are whole-document snapshots with the
 * selection that should be restored when the entry becomes current.
 */
export class HistoryManager {
  private stack: HistoryEntry[] = [];
  private index: number = -1;
  private readonly maxSize: number;
  private _lastSaveTime: number = 0;

  constructor(maxSize: number = 100) {
    this.maxSize = maxSize;
  }

  push(entry: HistoryEntry): void {
    if (this.index >= 0 && this.stack[this.index]?.html === entry.html) return;

    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(entry);

    if (this.stack.length > this.maxSize) {
      this.stack.shift();
    } else {
      this.index++;
    }
    this._lastSaveTime = Date.now();
  }

  /** Update the selection belonging to the current snapshot before a mutation. */
  updateCurrentSelection(selection: HistoryEntry['selection']): void {
    if (this.index >= 0 && this.stack[this.index]) {
      this.stack[this.index].selection = selection;
    }
  }

  undo(): HistoryEntry | null {
    if (!this.canUndo()) return null;
    this.index--;
    return this.stack[this.index] ?? null;
  }

  redo(): HistoryEntry | null {
    if (!this.canRedo()) return null;
    this.index++;
    return this.stack[this.index] ?? null;
  }

  canUndo(): boolean {
    return this.index > 0;
  }

  canRedo(): boolean {
    return this.index < this.stack.length - 1;
  }

  get lastSaveTime(): number {
    return this._lastSaveTime;
  }

  get state(): HistoryState {
    return { canUndo: this.canUndo(), canRedo: this.canRedo() };
  }
}
