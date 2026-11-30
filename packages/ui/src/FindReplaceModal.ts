import type { EditKitEditor } from '@editkit/core';
import { Modal } from './Modal';

interface FindMatch {
  node: Text;
  start: number;
  end: number;
}

type HighlightRegistry = Map<string, unknown>;

const HIGHLIGHT_NAME = 'editkit-fr-match';

export class FindReplaceModal extends Modal {
  private findInput!: HTMLInputElement;
  private replaceInput!: HTMLInputElement;
  private counterEl!: HTMLElement;
  private caseToggle!: HTMLButtonElement;
  private wordToggle!: HTMLButtonElement;
  private previousBtn!: HTMLButtonElement;
  private nextBtn!: HTMLButtonElement;
  private replaceBtn!: HTMLButtonElement;
  private replaceAllBtn!: HTMLButtonElement;
  private footerCloseBtn!: HTMLButtonElement;

  private caseSensitive = false;
  private wholeWord = false;
  private matches: FindMatch[] = [];
  private currentIndex = 0;
  private savedRange: Range | null = null;
  private activeHighlight: unknown = null;

  constructor(editor: EditKitEditor) {
    super(editor, {
      title: 'Find and replace',
      className: 'editkit-fr-modal',
      maxWidth: '520px',
    });

    this._buildUI();
    this._updateCounter();
  }

  private _buildUI(): void {
    const findRow = document.createElement('div');
    findRow.className = 'editkit-fr-row editkit-fr-row--find';

    const findLabel = document.createElement('label');
    findLabel.className = 'editkit-fr-label';
    findLabel.textContent = 'Find';

    this.findInput = document.createElement('input');
    this.findInput.type = 'text';
    this.findInput.className = 'editkit-fr-input';
    this.findInput.placeholder = 'Find in document';
    this.findInput.setAttribute('aria-label', 'Find');
    this.findInput.addEventListener('input', () => {
      this.currentIndex = 0;
      this._recomputeMatches();
    });
    this.findInput.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._navigate(e.shiftKey ? -1 : 1);
      }
    });
    findLabel.appendChild(this.findInput);

    this.counterEl = document.createElement('span');
    this.counterEl.className = 'editkit-fr-counter';
    this.counterEl.textContent = '0 of 0';
    this.counterEl.setAttribute('aria-live', 'polite');

    findRow.appendChild(findLabel);
    findRow.appendChild(this.counterEl);
    this.bodyEl.appendChild(findRow);

    const replaceRow = document.createElement('div');
    replaceRow.className = 'editkit-fr-row editkit-fr-row--replace';

    const replaceLabel = document.createElement('label');
    replaceLabel.className = 'editkit-fr-label';
    replaceLabel.textContent = 'Replace with';

    this.replaceInput = document.createElement('input');
    this.replaceInput.type = 'text';
    this.replaceInput.className = 'editkit-fr-input';
    this.replaceInput.placeholder = 'Replacement text';
    this.replaceInput.setAttribute('aria-label', 'Replace with');
    replaceLabel.appendChild(this.replaceInput);

    replaceRow.appendChild(replaceLabel);
    this.bodyEl.appendChild(replaceRow);

    const optionsRow = document.createElement('div');
    optionsRow.className = 'editkit-fr-row editkit-fr-row--options';

    this.caseToggle = this._makeToggle('Case sensitive', 'editkit-fr-toggle--case');
    this.caseToggle.addEventListener('click', (e) => {
      e.preventDefault();
      this.caseSensitive = !this.caseSensitive;
      this.caseToggle.setAttribute('aria-pressed', String(this.caseSensitive));
      this.caseToggle.classList.toggle('editkit-fr-toggle--active', this.caseSensitive);
      this.currentIndex = 0;
      this._recomputeMatches();
    });

    this.wordToggle = this._makeToggle('Whole word', 'editkit-fr-toggle--word');
    this.wordToggle.addEventListener('click', (e) => {
      e.preventDefault();
      this.wholeWord = !this.wholeWord;
      this.wordToggle.setAttribute('aria-pressed', String(this.wholeWord));
      this.wordToggle.classList.toggle('editkit-fr-toggle--active', this.wholeWord);
      this.currentIndex = 0;
      this._recomputeMatches();
    });

    optionsRow.appendChild(this.caseToggle);
    optionsRow.appendChild(this.wordToggle);
    this.bodyEl.appendChild(optionsRow);

    const actionsRow = document.createElement('div');
    actionsRow.className = 'editkit-fr-row editkit-fr-row--actions';

    this.previousBtn = this._makeButton('Previous', 'Previous match (Shift+Enter)', 'editkit-fr-btn--previous', () => this._navigate(-1));
    this.nextBtn = this._makeButton('Next', 'Next match (Enter)', 'editkit-fr-btn--next', () => this._navigate(1));
    this.replaceBtn = this._makeButton('Replace', 'Replace current match', 'editkit-fr-btn--replace', () => this._replaceCurrent());
    this.replaceAllBtn = this._makeButton('Replace all', 'Replace all matches', 'editkit-fr-btn--replace-all', () => this._replaceAll());
    this.footerCloseBtn = this._makeButton('Close', 'Close find and replace (Esc)', 'editkit-fr-btn--close', () => this.hide());

    actionsRow.appendChild(this.previousBtn);
    actionsRow.appendChild(this.nextBtn);
    actionsRow.appendChild(this.replaceBtn);
    actionsRow.appendChild(this.replaceAllBtn);
    actionsRow.appendChild(this.footerCloseBtn);
    this.bodyEl.appendChild(actionsRow);
  }

  private _makeButton(label: string, tooltip: string, className: string, action: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `editkit-fr-btn ${className}`;
    btn.textContent = label;
    btn.title = tooltip;
    btn.setAttribute('aria-label', tooltip);
    btn.setAttribute('data-editkit-tooltip', tooltip);
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      action();
    });
    return btn;
  }

  private _makeToggle(label: string, className: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `editkit-fr-toggle ${className}`;
    btn.textContent = label;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('data-editkit-tooltip', label);
    return btn;
  }

  private _recomputeMatches(): void {
    this._clearHighlights();
    this.matches = [];

    const query = this.findInput.value;
    if (query) {
      const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = this.wholeWord ? `\\b${escaped}\\b` : escaped;
      let regex: RegExp | null = null;
      try {
        regex = new RegExp(pattern, this.caseSensitive ? 'g' : 'gi');
      } catch {
        regex = null;
      }

      if (regex) {
        const walker = document.createTreeWalker(this.editor.contentEl, NodeFilter.SHOW_TEXT, {
          acceptNode: (node: Node) => {
            const parent = (node as Text).parentElement;
            if (!parent) return NodeFilter.FILTER_REJECT;
            const tag = parent.tagName;
            if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEMPLATE') {
              return NodeFilter.FILTER_REJECT;
            }
            if (parent.closest('[data-editkit-transient]')) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
          },
        });

        let current: Node | null = walker.nextNode();
        while (current) {
          const textNode = current as Text;
          const text = textNode.data || '';
          if (text) {
            regex.lastIndex = 0;
            let match: RegExpExecArray | null = regex.exec(text);
            while (match) {
              const start = match.index;
              const end = start + match[0].length;
              if (end > start) {
                this.matches.push({ node: textNode, start, end });
              } else {
                regex.lastIndex++;
              }
              match = regex.exec(text);
            }
          }
          current = walker.nextNode();
        }
      }
    }

    if (this.currentIndex >= this.matches.length) {
      this.currentIndex = this.matches.length > 0 ? this.matches.length - 1 : 0;
    }
    this._updateHighlights();
    this._updateCounter();
  }

  private _updateCounter(): void {
    const total = this.matches.length;
    const current = total === 0 ? 0 : Math.min(Math.max(this.currentIndex, 0), total - 1) + 1;
    this.counterEl.textContent = `${current} of ${total}`;
  }

  private _navigate(step: number): void {
    const total = this.matches.length;
    if (total === 0) {
      this._updateCounter();
      return;
    }
    this.currentIndex = ((this.currentIndex + step) % total + total) % total;
    const match = this.matches[this.currentIndex];
    if (!match) return;

    const range = document.createRange();
    range.setStart(match.node, match.start);
    range.setEnd(match.node, match.end);
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
    this._scrollToMatch(match);
    this._updateCounter();
  }

  private _replaceCurrent(): void {
    if (this.matches.length === 0) return;
    const index = Math.min(Math.max(this.currentIndex, 0), this.matches.length - 1);
    const match = this.matches[index];
    if (!match || !match.node.isConnected) return;

    const replacement = this.replaceInput.value;
    this.editor.transact(() => {
      const range = document.createRange();
      range.setStart(match.node, match.start);
      range.setEnd(match.node, match.end);
      range.deleteContents();

      let caretNode = match.node;
      let caretOffset = match.start;
      if (replacement) {
        caretNode = document.createTextNode(replacement);
        range.insertNode(caretNode);
        caretOffset = caretNode.data.length;
      }

      const caret = document.createRange();
      caret.setStart(caretNode, caretOffset);
      caret.collapse(true);
      const selection = window.getSelection();
      if (selection) {
        selection.removeAllRanges();
        selection.addRange(caret);
      }
    });

    this.currentIndex = index;
    this._recomputeMatches();
  }

  private _replaceAll(): void {
    if (this.matches.length === 0) return;
    const replacement = this.replaceInput.value;
    const ordered = this.matches.slice().sort((a, b) => {
      const position = a.node.compareDocumentPosition(b.node);
      if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return a.start - b.start;
    });

    this.editor.transact(() => {
      for (let i = ordered.length - 1; i >= 0; i--) {
        const match = ordered[i];
        if (!match.node.isConnected) continue;
        const range = document.createRange();
        range.setStart(match.node, match.start);
        range.setEnd(match.node, match.end);
        range.deleteContents();
        if (replacement) {
          range.insertNode(document.createTextNode(replacement));
        }
      }
    });

    this.currentIndex = 0;
    this._recomputeMatches();
  }

  private _scrollToMatch(match: FindMatch): void {
    const range = document.createRange();
    range.setStart(match.node, match.start);
    range.setEnd(match.node, match.end);
    const element = match.node.parentElement || this.editor.contentEl;

    const scrollElement = (): void => {
      if (typeof element.scrollIntoView === 'function') {
        element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };

    try {
      const rect = range.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) {
        scrollElement();
        return;
      }
      const scroller = this._scrollContainer(element);
      if (!scroller) {
        scrollElement();
        return;
      }
      const bounds = scroller.getBoundingClientRect();
      if (rect.top < bounds.top) scroller.scrollTop -= bounds.top - rect.top + 8;
      else if (rect.bottom > bounds.bottom) scroller.scrollTop += rect.bottom - bounds.bottom + 8;
      if (rect.left < bounds.left) scroller.scrollLeft -= bounds.left - rect.left + 8;
      else if (rect.right > bounds.right) scroller.scrollLeft += rect.right - bounds.right + 8;
    } catch {
      try {
        scrollElement();
      } catch {
        return;
      }
    }
  }

  private _scrollContainer(start: HTMLElement | null): HTMLElement | null {
    let element = start;
    while (element && element !== document.body) {
      const style = window.getComputedStyle(element);
      if (/(auto|scroll|overlay)/.test(`${style.overflowY} ${style.overflowX}`)) return element;
      if (element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1) {
        return element;
      }
      element = element.parentElement;
    }
    return this.editor.contentEl;
  }

  private _getHighlightRegistry(): HighlightRegistry | null {
    try {
      const scope = window as unknown as {
        CSS?: { highlights?: HighlightRegistry };
      };
      const registry = scope.CSS?.highlights;
      if (!registry || typeof registry.set !== 'function' || typeof registry.delete !== 'function') return null;
      return registry;
    } catch {
      return null;
    }
  }

  private _updateHighlights(): void {
    this._clearHighlights();
    if (this.matches.length === 0) return;

    const registry = this._getHighlightRegistry();
    const scope = window as unknown as {
      Highlight?: new (...ranges: Range[]) => unknown;
    };
    if (!registry || typeof scope.Highlight !== 'function') return;

    try {
      const ranges = this.matches.map((match) => {
        const range = document.createRange();
        range.setStart(match.node, match.start);
        range.setEnd(match.node, match.end);
        return range;
      });
      this.activeHighlight = new scope.Highlight(...ranges);
      registry.set(HIGHLIGHT_NAME, this.activeHighlight);
    } catch {
      this.activeHighlight = null;
    }
  }

  private _clearHighlights(): void {
    this.activeHighlight = null;
    try {
      this._getHighlightRegistry()?.delete(HIGHLIGHT_NAME);
    } catch {
      return;
    }
  }

  override show(): void {
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && this.editor.contentEl.contains(selection.anchorNode)) {
      this.savedRange = selection.getRangeAt(0).cloneRange();
    } else {
      this.savedRange = null;
    }

    super.show();
    this._recomputeMatches();
    setTimeout(() => {
      if (this._isDestroyed || !this.isOpen()) return;
      this.findInput.focus();
      this.findInput.select();
    }, 50);
  }

  override hide(): void {
    if (!this.isOpen()) return;
    this._clearHighlights();
    super.hide();

    if (this.editor.contentEl.isConnected) {
      this.editor.focus();
    }
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      if (this.savedRange && this.editor.contentEl.contains(this.savedRange.startContainer)) {
        selection.addRange(this.savedRange);
      }
    }
    this.savedRange = null;
  }

  override destroy(): void {
    this._clearHighlights();
    super.destroy();
  }
}
