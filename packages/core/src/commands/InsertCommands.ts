// ============================================================
// EditKit — Insert commands
// Images, links, math, panels and decorative dividers.
// ============================================================

import {
  escapeHTML,
  focusElementContents,
  isBackwardSelection,
  normalizeSafeURL,
  setSelection,
} from '../internal/dom';
import type { DividerOptions, PanelType } from '../types';
import type { CommandContext } from './CommandContext';

const PANEL_PLACEHOLDERS: Record<PanelType, string> = {
  info: 'Enter your info content...',
  warning: 'Enter your warning content...',
  error: 'Enter your error content...',
  success: 'Enter your success content...',
  note: 'Enter your note content...',
};

const PANEL_ICONS: Record<PanelType, string> = {
  info: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
  warning: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
  error: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
  success: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>',
  note: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>',
};

export class InsertCommands {
  constructor(private readonly host: CommandContext) {}

  insertImage(opts: { src: string; alt?: string; title?: string; width?: string; height?: string }): void {
    const safeSrc = normalizeSafeURL(opts.src, 'image');
    if (!safeSrc) return;
    this.host.ensureFocus();
    const img = document.createElement('img');
    img.src = safeSrc;
    if (opts.alt) img.alt = opts.alt;
    if (opts.title) img.title = opts.title;
    img.classList.add('editkit-image');

    img.style.width = opts.width || '480px';
    img.style.maxWidth = '100%';
    img.style.height = opts.height || 'auto';
    img.style.display = 'block';
    img.style.margin = '1em 0';

    const p = document.createElement('p');
    this.host.setHTML(p, '<br>');

    const block = this.host.getActiveBlock();
    if (block && block !== this.host.contentEl && block.parentNode) {
      block.parentNode.insertBefore(img, block.nextSibling);
      block.parentNode.insertBefore(p, img.nextSibling);
    } else {
      this.host.contentEl.appendChild(img);
      this.host.contentEl.appendChild(p);
    }

    this.host.commit();
  }

  setLink(opts: { url: string; target?: string }): void {
    const safeURL = normalizeSafeURL(opts.url, 'link');
    if (!safeURL) return;
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const backward = isBackwardSelection(selection);
    const range = selection.getRangeAt(0);
    if (range.collapsed) {
      const anchor = document.createElement('a');
      anchor.href = safeURL;
      anchor.textContent = safeURL;
      this._applyLinkTarget(anchor, opts.target);
      range.insertNode(anchor);

      const after = document.createRange();
      after.setStartAfter(anchor);
      after.collapse(true);
      selection.removeAllRanges();
      selection.addRange(after);
    } else {
      const existing = this._findAncestor(selection.anchorNode, 'A') as HTMLAnchorElement | null;
      if (existing) {
        existing.href = safeURL;
        this._applyLinkTarget(existing, opts.target);
      } else {
        const contents = range.extractContents();
        const anchor = document.createElement('a');
        anchor.href = safeURL;
        this._applyLinkTarget(anchor, opts.target);
        anchor.appendChild(contents);
        range.insertNode(anchor);

        const wrapped = document.createRange();
        wrapped.selectNodeContents(anchor);
        if (backward) {
          setSelection(selection, wrapped.endContainer, wrapped.endOffset, wrapped.startContainer, wrapped.startOffset);
        } else {
          selection.removeAllRanges();
          selection.addRange(wrapped);
        }
      }
    }

    this.host.commit();
  }

  unsetLink(): void {
    this.host.ensureFocus();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const anchor = this._findAncestor(selection.anchorNode, 'A');
    if (!anchor) return;

    const parent = anchor.parentNode;
    if (!parent) return;
    while (anchor.firstChild) parent.insertBefore(anchor.firstChild, anchor);
    parent.removeChild(anchor);

    this.host.commit();
  }

  insertMath(opts: { latex: string; type: 'block' | 'inline' }): HTMLElement {
    this.host.ensureFocus();
    const selection = window.getSelection();

    if (opts.type === 'block') {
      const el = document.createElement('div');
      el.classList.add('editkit-math-block');
      el.setAttribute('data-math', opts.latex);
      el.setAttribute('contenteditable', 'false');
      el.setAttribute('data-editkit-runtime-attrs', '');
      this.host.setHTML(el, this._renderMath(opts.latex));

      const block = this.host.getActiveBlock() || this.host.contentEl;
      if (block === this.host.contentEl) {
        this.host.contentEl.appendChild(el);
      } else {
        block.parentNode!.insertBefore(el, block.nextSibling);
      }

      if (!el.nextElementSibling || el.nextElementSibling.tagName !== 'P') {
        const p = document.createElement('p');
        this.host.setHTML(p, '<br>');
        el.parentNode!.insertBefore(p, el.nextSibling);
      }

      this.host.commit();
      return el;
    }

    const el = document.createElement('span');
    el.classList.add('editkit-math-inline');
    el.setAttribute('data-math', opts.latex);
    el.setAttribute('contenteditable', 'false');
    el.setAttribute('data-editkit-runtime-attrs', '');
    this.host.setHTML(el, this._renderMath(opts.latex));

    if (selection && selection.rangeCount > 0 && selection.anchorNode && this.host.contentEl.contains(selection.anchorNode)) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      range.insertNode(el);
      range.setStartAfter(el);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      this.host.contentEl.appendChild(el);
    }

    this.host.commit();
    return el;
  }

  insertPanel(type: PanelType = 'info', initialContent?: string): HTMLElement {
    this.host.ensureFocus();
    const selection = window.getSelection();

    const panel = document.createElement('div');
    panel.classList.add('editkit-panel', `editkit-panel--${type}`);
    panel.setAttribute('data-panel-type', type);

    const icon = document.createElement('div');
    icon.classList.add('editkit-panel-icon');
    icon.setAttribute('contenteditable', 'false');
    icon.setAttribute('data-editkit-runtime-attrs', '');
    this.host.setHTML(icon, PANEL_ICONS[type]);

    const body = document.createElement('div');
    body.classList.add('editkit-panel-body');
    body.setAttribute('data-placeholder', PANEL_PLACEHOLDERS[type] || 'Enter panel content...');

    if (initialContent) {
      this.host.setHTML(body, this.host.sanitizeHTML(`<p>${initialContent}</p>`));
    } else if (selection && selection.rangeCount > 0 && !selection.isCollapsed && selection.anchorNode && this.host.contentEl.contains(selection.anchorNode)) {
      const range = selection.getRangeAt(0);
      const fragment = range.extractContents();
      const p = document.createElement('p');
      p.appendChild(fragment);
      body.appendChild(p);
    } else {
      const p = document.createElement('p');
      this.host.setHTML(p, '<br>');
      body.appendChild(p);
    }

    panel.appendChild(icon);
    panel.appendChild(body);

    const block = this.host.getActiveBlock();
    if (block && block !== this.host.contentEl) {
      block.parentNode!.insertBefore(panel, block.nextSibling);
    } else {
      this.host.contentEl.appendChild(panel);
    }

    const nextP = document.createElement('p');
    this.host.setHTML(nextP, '<br>');
    panel.parentNode!.insertBefore(nextP, panel.nextSibling);

    const firstP = body.querySelector('p') || body;
    focusElementContents(firstP, 'start');

    this.host.commit();
    return panel;
  }

  insertCustomDivider(options: DividerOptions = {}): HTMLElement {
    this.host.ensureFocus();
    const color = options.color || '#000000';
    const style = options.style || 'solid';
    const width = options.width || '100%';
    const thickness = options.thickness !== undefined ? options.thickness : 1;

    const renderedThickness = style === 'double' ? Math.max(thickness * 2, 3) : thickness;

    const hr = document.createElement('hr');
    hr.classList.add('editkit-custom-divider');
    hr.style.border = 'none';
    hr.style.borderTop = `${renderedThickness}px ${style} ${color}`;
    hr.style.width = width;
    hr.style.margin = '24px auto';
    hr.style.display = 'block';

    const p = document.createElement('p');
    this.host.setHTML(p, '<br>');

    const block = this.host.getActiveBlock();
    if (block && block !== this.host.contentEl && block.parentNode) {
      block.parentNode.insertBefore(hr, block.nextSibling);
      block.parentNode.insertBefore(p, hr.nextSibling);
    } else {
      this.host.contentEl.appendChild(hr);
      this.host.contentEl.appendChild(p);
    }

    focusElementContents(p, 'start');
    this.host.commit();
    return hr;
  }

  private _renderMath(latex: string): string {
    let html = escapeHTML(latex);
    html = html.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '<span class="editkit-math-frac"><span class="editkit-math-num">$1</span><span class="editkit-math-den">$2</span></span>');
    html = html.replace(/\\sqrt\s*\{([^{}]+)\}/g, '<span class="editkit-math-sqrt"><span class="editkit-math-sqrt-sym">√</span><span class="editkit-math-sqrt-body">$1</span></span>');
    html = html.replace(/\\int/g, '<span class="editkit-math-symbol">∫</span>');
    html = html.replace(/\\sum/g, '<span class="editkit-math-symbol">∑</span>');
    html = html.replace(/\\prod/g, '<span class="editkit-math-symbol">∏</span>');
    html = html.replace(/\\lim/g, '<span class="editkit-math-func">lim</span>');
    html = html.replace(/\\infty/g, '∞');
    html = html.replace(/\\partial/g, '∂');
    html = html.replace(/\\nabla/g, '∇');
    html = html.replace(/\\alpha/g, 'α');
    html = html.replace(/\\beta/g, 'β');
    html = html.replace(/\\gamma/g, 'γ');
    html = html.replace(/\\theta/g, 'θ');
    html = html.replace(/\\pi/g, 'π');
    html = html.replace(/\\pm/g, '±');
    html = html.replace(/\\times/g, '×');
    html = html.replace(/\\div/g, '÷');
    html = html.replace(/\\leq/g, '≤');
    html = html.replace(/\\geq/g, '≥');
    html = html.replace(/\\neq/g, '≠');
    html = html.replace(/\\approx/g, '≈');
    html = html.replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>');
    html = html.replace(/\^([a-zA-Z0-9])/g, '<sup>$1</sup>');
    html = html.replace(/_\{([^{}]+)\}/g, '<sub>$1</sub>');
    html = html.replace(/_([a-zA-Z0-9])/g, '<sub>$1</sub>');
      html = html.replace(/\\begin\{(?:p?matrix|bmatrix|Bmatrix|vmatrix|Vmatrix)\}([\s\S]*?)\\end\{(?:p?matrix|bmatrix|Bmatrix|vmatrix|Vmatrix)\}/g, (_match, body) => {
        const rows = body.split('\\\\').filter(part => part.trim()).map(row => row.split('&').map(cell => `<span class="editkit-math-cell">${cell.trim()}</span>`));
        return `<span class="editkit-math-matrix">${rows.map(row => `<span class="editkit-math-matrix-row">${row.join('')}</span>`).join('')}</span>`;
      });
      html = html.replace(/\\left([([{|.])/g, '<span class="editkit-math-bracket">$1</span>');
      html = html.replace(/\\right([)\]}|.])/g, '<span class="editkit-math-bracket">$1</span>');
    return `<span class="editkit-math-rendered">${html}</span>`;
  }

  private _applyLinkTarget(anchor: HTMLAnchorElement, target?: string): void {
    if (!target) return;
    anchor.target = target;
    if (target === '_blank') anchor.rel = 'noopener noreferrer';
  }

  private _findAncestor(node: Node | null, tagName: string): Element | null {
    let current: Node | null = node;
    while (current && current !== this.host.contentEl) {
      if (current.nodeType === Node.ELEMENT_NODE && (current as Element).tagName === tagName) {
        return current as Element;
      }
      current = current.parentNode;
    }
    return null;
  }
}
