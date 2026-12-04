// ============================================================
// EditKit — Inline formatting commands
// Range/DOM based replacements for document.execCommand toggles.
// ============================================================

import type { CommandContext } from './CommandContext';
import { isBackwardSelection, setSelection } from '../internal/dom';

const INLINE_TAG_BY_FORMAT: Record<string, string> = {
  bold: 'STRONG',
  italic: 'EM',
  underline: 'U',
  strikethrough: 'S',
  subscript: 'SUB',
  superscript: 'SUP',
};

export type InlineFormat = keyof typeof INLINE_TAG_BY_FORMAT;

export class InlineFormattingCommands {
  constructor(private readonly host: CommandContext) {}

  toggle(format: InlineFormat): void {
    const tag = INLINE_TAG_BY_FORMAT[format];
    if (tag) this.toggleTag(tag);
  }

  toggleTag(tagName: string): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const backward = isBackwardSelection(selection);
    const range = selection.getRangeAt(0);

    if (this.host.isWrappedIn(tagName)) {
      this._unwrapSelection(tagName, range, backward);
    } else if (!range.collapsed) {
      this._wrapRange(tagName, range, backward);
    } else {
      return;
    }

    this.host.commit();
  }

  setStyle(property: string, value: string): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

    const backward = isBackwardSelection(selection);
    const range = selection.getRangeAt(0);
    const span = document.createElement('span');
    (span.style as any)[property] = value;
    const contents = range.extractContents();
    span.appendChild(contents);
    range.insertNode(span);

    const newRange = document.createRange();
    newRange.selectNodeContents(span);
    if (backward) {
      setSelection(selection, newRange.endContainer, newRange.endOffset, newRange.startContainer, newRange.startOffset);
    } else {
      selection.removeAllRanges();
      selection.addRange(newRange);
    }

    this.host.commit();
  }

  removeStyle(property: string): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    let node: Node | null = selection.anchorNode;
    while (node && node !== this.host.contentEl) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (el.tagName === 'SPAN' && (el.style as any)[property]) {
          (el.style as any)[property] = '';
          if (!el.getAttribute('style')?.trim()) {
            const parent = el.parentNode!;
            while (el.firstChild) parent.insertBefore(el.firstChild, el);
            parent.removeChild(el);
          }
          break;
        }
      }
      node = node.parentNode;
    }

    this.host.commit();
  }

  setFontFamily(family: string): void {
    this.host.setCurrentFontFamily(family);
    const selection = window.getSelection();
    const hasRange = selection && !selection.isCollapsed &&
      selection.anchorNode && this.host.contentEl.contains(selection.anchorNode);

    if (hasRange) {
      this.setStyle('fontFamily', `"${family}", -apple-system, sans-serif`);
    } else {
      this.host.contentEl.style.fontFamily = `"${family}", -apple-system, sans-serif`;
      this.host.commit();
    }
  }

  setFontSize(sizeInPx: number): void {
    this.host.setCurrentFontSize(sizeInPx);
    const selection = window.getSelection();
    const hasRange = selection && !selection.isCollapsed &&
      selection.anchorNode && this.host.contentEl.contains(selection.anchorNode);

    if (hasRange) {
      this.setStyle('fontSize', `${sizeInPx}px`);
    } else {
      this.host.contentEl.style.fontSize = `${sizeInPx}px`;
      this.host.commit();
    }
  }

  /** Wrap every text segment in the range, so selections may cross blocks. */
  private _wrapRange(tagName: string, range: Range, backward: boolean): void {
    const segments = this._selectedTextSegments(range);
    if (segments.length === 0) return;

    const created: HTMLElement[] = [];
    for (const segment of segments) {
      if (this._hasAncestor(segment.node, tagName)) continue;
      const wrapper = document.createElement(tagName);
      wrapper.textContent = segment.text;
      const parent = segment.node.parentNode;
      if (!parent) continue;
      const remainder = segment.node.splitText(segment.start);
      remainder.splitText(segment.end - segment.start);
      parent.replaceChild(wrapper, remainder);
      created.push(wrapper);
    }

    this._selectRange(created, backward);
  }

  /** Unwrap target-tag ancestors that intersect the selection. */
  private _unwrapSelection(tagName: string, range: Range, backward: boolean): void {
    const root = this.host.contentEl;
    const wrappers: HTMLElement[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let current = walker.nextNode();
    while (current) {
      const el = current as HTMLElement;
      if (el.tagName === tagName && range.intersectsNode(el)) {
        wrappers.push(el);
      }
      current = walker.nextNode();
    }

    if (wrappers.length === 0) return;

    const first = wrappers[0];
    const last = wrappers[wrappers.length - 1];
    const startAnchor = document.createRange();
    startAnchor.setStartBefore(first);
    startAnchor.collapse(true);
    const endAnchor = document.createRange();
    endAnchor.setStartAfter(last);
    endAnchor.collapse(true);

    for (const wrapper of wrappers) {
      const parent = wrapper.parentNode;
      if (!parent) continue;
      while (wrapper.firstChild) parent.insertBefore(wrapper.firstChild, wrapper);
      parent.removeChild(wrapper);
    }

    const selection = window.getSelection();
    if (!selection) return;
    const startNode = this._resolveBoundary(startAnchor, root);
    const endNode = this._resolveBoundary(endAnchor, root);
    if (!startNode || !endNode) return;
    if (backward) {
      setSelection(selection, endNode.node, endNode.offset, startNode.node, startNode.offset);
    } else {
      setSelection(selection, startNode.node, startNode.offset, endNode.node, endNode.offset);
    }
  }

  private _resolveBoundary(range: Range, root: HTMLElement): { node: Node; offset: number } | null {
    if (!root.contains(range.startContainer)) return null;
    return { node: range.startContainer, offset: range.startOffset };
  }

  private _selectedTextSegments(range: Range): Array<{ node: Text; start: number; end: number; text: string }> {
    const root = range.commonAncestorContainer.nodeType === Node.TEXT_NODE
      ? range.commonAncestorContainer.parentElement
      : range.commonAncestorContainer as Element;
    if (!root || !this.host.contentEl.contains(root)) return [];

    const segments: Array<{ node: Text; start: number; end: number; text: string }> = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode() as Text | null;
    while (node) {
      if (node.data.length > 0 && range.intersectsNode(node)) {
        const start = node === range.startContainer ? range.startOffset : 0;
        const end = node === range.endContainer ? range.endOffset : node.data.length;
        if (end > start) {
          segments.push({
            node,
            start,
            end,
            text: node.data.slice(start, end),
          });
        }
      }
      node = walker.nextNode() as Text | null;
    }
    return segments;
  }

  private _selectRange(created: HTMLElement[], backward: boolean): void {
    if (created.length === 0) return;
    const selection = window.getSelection();
    if (!selection) return;

    const range = document.createRange();
    range.setStartBefore(created[0]);
    range.setEndAfter(created[created.length - 1]);
    if (backward) {
      setSelection(selection, range.endContainer, range.endOffset, range.startContainer, range.startOffset);
    } else {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  }

  private _hasAncestor(node: Node, tagName: string): boolean {
    let current: Node | null = node.parentNode;
    while (current && current !== this.host.contentEl) {
      if (current.nodeType === Node.ELEMENT_NODE && (current as Element).tagName === tagName) {
        return true;
      }
      current = current.parentNode;
    }
    return false;
  }
}
