// ============================================================
// EditKit — Command context contract
//
// Command services receive only the editor capabilities they need. The
// editor remains the composition root and owns DOM, history and events.
// ============================================================

import type { EditKitConfig, TableCellInfo } from '../types';

export interface CommandContext {
  readonly contentEl: HTMLElement;
  readonly config: Readonly<EditKitConfig>;

  ensureFocus(): void;
  focusElement(element: Element, position?: 'start' | 'end'): void;
  restoreFocus(): void;
  /** Persist one undo step and emit one update (transaction-aware). */
  commit(): void;

  getActiveBlock(): HTMLElement | null;
  getSelectedBlocks(): HTMLElement[];
  isInsideTag(tagName: string): boolean;
  isWrappedIn(tagName: string): boolean;
  unwrapClosest(tagName: string): void;

  setHTML(element: Element, html: string): void;
  sanitizeHTML(html: string): string;

  resolveTableInfo(
    table?: HTMLTableElement,
    cell?: HTMLTableCellElement,
  ): TableCellInfo | null;

  getCurrentFontFamily(): string;
  setCurrentFontFamily(family: string): void;
  getCurrentFontSize(): number;
  setCurrentFontSize(size: number): void;
  getCurrentLineHeight(): string;
  setCurrentLineHeight(height: string): void;
}
