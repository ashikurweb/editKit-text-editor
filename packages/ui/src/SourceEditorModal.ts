import type { EditKitEditor } from '@editkit/core';
import { Modal } from './Modal';
import { showToast } from './Toast';

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

export interface SourceValidation {
  issues: string[];
  stripped: string[];
}

export function validateSource(html: string, sanitize: (value: string) => string): SourceValidation {
  const issues: string[] = [];
  const stack: string[] = [];
  for (const match of html.matchAll(/<\/?([a-zA-Z][\w-]*)(?:\s[^>]*)?>/g)) {
    const tag = match[1].toLowerCase();
    if (VOID_TAGS.has(tag)) continue;
    if (match[0].startsWith('</')) {
      const last = stack.pop();
      if (last !== tag) issues.push(`Unexpected closing tag </${tag}> (expected </${last || 'none'}>)`);
    } else {
      stack.push(tag);
    }
  }
  if (stack.length) issues.push(`Unclosed tags: ${stack.join(', ')}`);

  const safe = sanitize(html);
  const stripped = new Set<string>();
  const originalTags = Array.from(html.matchAll(/<([a-zA-Z][\w-]*)/g), match => match[1].toLowerCase());
  const safeTags = Array.from(safe.matchAll(/<([a-zA-Z][\w-]*)/g), match => match[1].toLowerCase());
  const safeSet = new Set(safeTags);
  for (const tag of new Set(originalTags)) {
    if (!safeSet.has(tag)) stripped.add(`<${tag}>`);
  }
  for (const match of html.matchAll(/\s(on[a-z]+|srcdoc|srcset|formaction)\s*=/gi)) stripped.add(match[1].toLowerCase());
  for (const match of html.matchAll(/(href|src)\s*=\s*["']?(javascript:|data:text\/html)/gi)) stripped.add(`${match[1]}="${match[2]}"`);

  return { issues, stripped: Array.from(stripped) };
}

export function formatSource(html: string): string {
  const lines = html.replace(/>\s*</g, '>\n<').split('\n').map(line => line.trim());
  let depth = 0;
  return lines.map(line => {
    if (line.startsWith('</')) depth = Math.max(0, depth - 1);
    const output = '  '.repeat(depth) + line;
    if (line.startsWith('<') && !line.startsWith('</') && !line.startsWith('<!') && !line.endsWith('/>') && !VOID_TAGS.has(line.slice(1).split(/[\s>]/)[0].toLowerCase())) depth++;
    return output;
  }).join('\n');
}

export class SourceEditorModal extends Modal {
  private textarea!: HTMLTextAreaElement;
  private overlay!: HTMLElement;
  private preview!: HTMLElement;
  private validationEl!: HTMLElement;
  private split = false;
  private device: 'desktop' | 'tablet' | 'mobile' = 'desktop';

  constructor(editor: EditKitEditor) {
    super(editor, { title: 'HTML source', className: 'editkit-source-modal', maxWidth: '1100px' });
    this._buildUI();
  }

  private _buildUI(): void {
    const toolbar = document.createElement('div');
    toolbar.className = 'editkit-src-toolbar';

    toolbar.appendChild(this._button('Format', () => {
      this.textarea.value = formatSource(this.textarea.value);
      this._update();
    }));
    toolbar.appendChild(this._button('Split view', () => {
      this.split = !this.split;
      this.preview.classList.toggle('editkit-src-preview--visible', this.split);
      this._update();
    }));
    for (const device of ['desktop', 'tablet', 'mobile'] as const) {
      toolbar.appendChild(this._button(device, () => {
        this.device = device;
        this._update();
      }, `editkit-src-device-${device}`));
    }
    toolbar.appendChild(this._button('Import .html', () => this._importFile()));
    toolbar.appendChild(this._button('Copy', () => {
      if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(this.textarea.value);
    }));
    toolbar.appendChild(this._button('Download', () => this._download()));
    toolbar.appendChild(this._button('Apply', () => this._apply(), 'editkit-src-apply'));

    const editorWrap = document.createElement('div');
    editorWrap.className = 'editkit-src-editor';
    this.textarea = document.createElement('textarea');
    this.textarea.className = 'editkit-src-textarea';
    this.textarea.setAttribute('aria-label', 'HTML source');
    this.textarea.setAttribute('spellcheck', 'false');
    this.textarea.addEventListener('input', () => this._update());
    this.textarea.addEventListener('scroll', () => {
      if (this.overlay) this.overlay.scrollTop = this.textarea.scrollTop;
    });
    this.overlay = document.createElement('pre');
    this.overlay.className = 'editkit-src-overlay';
    this.overlay.setAttribute('aria-hidden', 'true');
    editorWrap.appendChild(this.overlay);
    editorWrap.appendChild(this.textarea);

    this.preview = document.createElement('div');
    this.preview.className = 'editkit-src-preview';

    this.validationEl = document.createElement('div');
    this.validationEl.className = 'editkit-src-validation';
    this.validationEl.setAttribute('role', 'status');

    const main = document.createElement('div');
    main.className = 'editkit-src-main';
    main.appendChild(editorWrap);
    main.appendChild(this.preview);

    this.bodyEl.appendChild(toolbar);
    this.bodyEl.appendChild(main);
    this.bodyEl.appendChild(this.validationEl);
  }

  private _button(label: string, action: () => void, className?: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = className ? `editkit-src-btn ${className}` : 'editkit-src-btn';
    button.addEventListener('click', action);
    return button;
  }

  private _importFile(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.html,text/html';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        this.textarea.value = String(reader.result || '');
        this._update();
      };
      reader.readAsText(file);
    };
    input.click();
  }

  private _download(): void {
    const blob = new Blob([this.textarea.value], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'editkit-document.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private _apply(): void {
    const html = this.textarea.value;
    const validation = validateSource(html, value => this.editor.sanitize(value));
    if (validation.stripped.length) {
      showToast(this.editor, {
        message: `Removed on apply: ${validation.stripped.join(', ')}`,
        type: 'warning',
      });
    }
    this.editor.transact(() => this.editor.setContent(html));
    this.hide();
  }

  private _update(): void {
    const value = this.textarea.value;
    const safe = this.editor.sanitize(value);
    this.overlay.textContent = '';
    const tokens = value.split(/(<\/?[\w-]+[^>]*>|&[a-z]+;)/gi);
    for (const token of tokens) {
      if (!token) continue;
      const span = document.createElement('span');
      if (token.startsWith('<')) span.className = 'editkit-src-token-tag';
      else if (token.startsWith('&')) span.className = 'editkit-src-token-entity';
      span.textContent = token;
      this.overlay.appendChild(span);
    }

    this.preview.textContent = '';
    const paper = document.createElement('div');
    paper.className = `editkit-preview-paper editkit-preview-paper--${this.device} editkit-content`;
    paper.innerHTML = safe;
    this.preview.appendChild(paper);

    const validation = validateSource(value, html => this.editor.sanitize(html));
    this.validationEl.textContent = '';
    if (validation.issues.length) {
      const issues = document.createElement('div');
      issues.className = 'editkit-src-issues';
      issues.textContent = validation.issues.join(' · ');
      this.validationEl.appendChild(issues);
    }
    if (validation.stripped.length) {
      const stripped = document.createElement('div');
      stripped.className = 'editkit-src-stripped';
      stripped.textContent = `Will be removed: ${validation.stripped.join(', ')}`;
      this.validationEl.appendChild(stripped);
    }
    if (!validation.issues.length && !validation.stripped.length) {
      this.validationEl.textContent = 'Valid HTML';
    }
  }

  override show(): void {
    this.textarea.value = this.editor.getHTML();
    this._update();
    super.show();
  }
}
