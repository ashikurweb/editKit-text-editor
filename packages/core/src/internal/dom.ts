// ============================================================
// EditKit — DOM helpers
// Pure, editor-independent functions shared by core services.
// ============================================================

import {
  BLOCK_TAGS,
  HIGHLIGHT_SELECTOR,
  RUNTIME_ATTRIBUTES_SELECTOR,
  TRANSIENT_CONTENT_SELECTOR,
} from './constants';
import type { SavedSelection } from '../types';

/** Clone content without runtime-only UI nodes and attributes. */
export function cloneSerializableContent(contentEl: HTMLElement): HTMLElement {
  const clone = contentEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(TRANSIENT_CONTENT_SELECTOR).forEach(element => element.remove());
  clone.querySelectorAll(HIGHLIGHT_SELECTOR).forEach(element => {
    element.replaceWith(element.textContent || '');
  });
  clone.querySelectorAll('.editkit-cell-selected').forEach(cell => {
    cell.classList.remove('editkit-cell-selected');
  });
  clone.querySelectorAll(RUNTIME_ATTRIBUTES_SELECTOR).forEach(element => {
    element.removeAttribute('contenteditable');
    element.removeAttribute('spellcheck');
    element.removeAttribute('data-editkit-runtime-attrs');
  });
  return clone;
}

/** Return true when serialization must use a sanitized clone. */
export function hasSerializableRuntimeState(contentEl: HTMLElement): boolean {
  return contentEl.matches(
    `${TRANSIENT_CONTENT_SELECTOR},${HIGHLIGHT_SELECTOR},.editkit-cell-selected,${RUNTIME_ATTRIBUTES_SELECTOR}`,
  ) || Boolean(contentEl.querySelector(
    `${TRANSIENT_CONTENT_SELECTOR},${HIGHLIGHT_SELECTOR},.editkit-cell-selected,${RUNTIME_ATTRIBUTES_SELECTOR}`,
  ));
}

/** Validate a link/image URL against the editor's safe schemes. */
export function normalizeSafeURL(value: string, kind: 'link' | 'image'): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const compact = trimmed.replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
  const scheme = compact.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  if (!scheme) return trimmed;

  if (kind === 'link') {
    return ['http', 'https', 'mailto', 'tel'].includes(scheme) ? trimmed : null;
  }

  if (['http', 'https', 'blob'].includes(scheme)) return trimmed;
  if (
    scheme === 'data' &&
    /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(compact)
  ) {
    return trimmed;
  }
  return null;
}

/** Path of child indexes from `root` to `target`. */
export function getNodePath(root: Node, target: Node): number[] {
  const path: number[] = [];
  let current: Node | null = target;
  while (current && current !== root) {
    const parent: Node | null = current.parentNode;
    if (!parent) break;
    const children = Array.from(parent.childNodes);
    const idx = children.indexOf(current as ChildNode);
    if (idx === -1) break;
    path.unshift(idx);
    current = parent;
  }
  return path;
}

/** Resolve a child-index path created by `getNodePath`. */
export function getNodeFromPath(root: Node, path: number[]): Node | null {
  let current: Node = root;
  for (const idx of path) {
    if (!current.childNodes[idx]) return null;
    current = current.childNodes[idx];
  }
  return current;
}

/** Convert a DOM boundary into a logical text offset within the editor. */
function getTextOffset(root: Node, node: Node, offset: number): number {
  const range = document.createRange();
  range.setStart(root, 0);
  range.setEnd(node, offset);
  return range.toString().length;
}

/** Resolve a logical text offset to a text-node boundary in the current DOM. */
function getBoundaryAtTextOffset(root: Node, offset: number): { node: Node; offset: number } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  let remaining = Math.max(0, offset);
  let last: Node | null = null;

  while (node) {
    last = node;
    const length = node.textContent?.length ?? 0;
    if (remaining <= length) return { node, offset: remaining };
    remaining -= length;
    node = walker.nextNode();
  }

  return last
    ? { node: last, offset: last.textContent?.length ?? 0 }
    : { node: root, offset: 0 };
}

/** Closest block-level element between `node` and `root`. */
export function findClosestBlock(node: Node, root: Node): HTMLElement | null {
  if (!node || !root || !root.contains(node)) return null;
  let current: Node | null = node;
  while (current && current !== root) {
    if (
      current.nodeType === Node.ELEMENT_NODE &&
      BLOCK_TAGS.has((current as HTMLElement).tagName)
    ) {
      return current as HTMLElement;
    }
    current = current.parentNode;
  }
  return null;
}

/** Top-level blocks intersected by the current selection. */
export function getSelectedBlocks(root: HTMLElement): HTMLElement[] {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return [];

  const range = selection.getRangeAt(0);
  const blocks: HTMLElement[] = [];

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as HTMLElement;
    if (range.intersectsNode(el)) {
      blocks.push(el);
    }
  }

  if (blocks.length === 0) {
    const block = findClosestBlock(range.startContainer, root);
    if (block) blocks.push(block);
  }

  return blocks;
}

/** Capture the current DOM selection as serializable paths. */
export function captureSelection(root: HTMLElement): SavedSelection | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  if (!selection.anchorNode || !selection.focusNode) return null;
  if (!root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return null;

  return {
    anchorPath: getNodePath(root, selection.anchorNode),
    anchorOffset: selection.anchorOffset,
    focusPath: getNodePath(root, selection.focusNode),
    focusOffset: selection.focusOffset,
    anchorTextOffset: getTextOffset(root, selection.anchorNode, selection.anchorOffset),
    focusTextOffset: getTextOffset(root, selection.focusNode, selection.focusOffset),
  };
}

/** Return true when the current selection is anchored after its focus. */
export function isBackwardSelection(selection: Selection): boolean {
  if (!selection.anchorNode || !selection.focusNode || selection.isCollapsed) return false;

  const anchor = document.createRange();
  anchor.setStart(selection.anchorNode, selection.anchorOffset);
  anchor.collapse(true);
  const focus = document.createRange();
  focus.setStart(selection.focusNode, selection.focusOffset);
  focus.collapse(true);

  // START_TO_START is 0 in the DOM Range comparison constants.
  return anchor.compareBoundaryPoints(0, focus) > 0;
}

/** Apply anchor/focus without normalizing a backward selection to forward order. */
export function setSelection(
  selection: Selection,
  anchorNode: Node,
  anchorOffset: number,
  focusNode: Node,
  focusOffset: number,
): void {
  if (typeof selection.setBaseAndExtent === 'function') {
    selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
    return;
  }

  const range = document.createRange();
  range.setStart(anchorNode, anchorOffset);
  range.setEnd(focusNode, focusOffset);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Restore a selection created by `captureSelection`. */
export function restoreSelection(root: HTMLElement, saved: SavedSelection | null): void {
  if (!saved) return;
  try {
    const selection = window.getSelection();
    if (!selection) return;

    if (saved.anchorTextOffset !== undefined && saved.focusTextOffset !== undefined) {
      const anchor = getBoundaryAtTextOffset(root, saved.anchorTextOffset);
      const focus = getBoundaryAtTextOffset(root, saved.focusTextOffset);
      setSelection(selection, anchor.node, anchor.offset, focus.node, focus.offset);
      return;
    }

    const anchor = getNodeFromPath(root, saved.anchorPath);
    const focus = getNodeFromPath(root, saved.focusPath);
    if (!anchor || !focus) return;
    const anchorOffset = Math.min(saved.anchorOffset, anchor.textContent?.length ?? 0);
    const focusOffset = Math.min(saved.focusOffset, focus.textContent?.length ?? 0);
    setSelection(selection, anchor, anchorOffset, focus, focusOffset);
  } catch {
    // Selection paths can become stale after external DOM changes.
  }
}

/** Collapse the caret at the start or end of an element's contents. */
export function focusElementContents(el: Element, position: 'start' | 'end' = 'end'): void {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(position === 'start');
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** Escape text for safe interpolation into an HTML string. */
export function escapeHTML(text: string): string {
  return text.replace(/[&<>"']/g, char => {
    switch (char) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}
