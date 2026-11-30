// ============================================================
// EditKit — Versioned JSON document codec
//
// `serialize()` converts the editor DOM into a versioned, serializable
// document. `parse()` validates the input, normalizes unknown nodes, and
// builds a detached DOM fragment. No HTML string is interpolated with
// untrusted values; text goes through textContent and custom blocks are
// re-sanitized before they are inserted.
// ============================================================

import { MARK_TAG_MAP, TAG_MARK_MAP } from '../internal/constants';
import { escapeHTML } from '../internal/dom';
import type {
  EditorJSON,
  MarkJSON,
  NodeJSON,
  PanelType,
} from '../types';

export const JSON_DOCUMENT_VERSION = 2;

const BLOCK_NODE_TYPES = new Set([
  'paragraph', 'heading', 'blockquote', 'codeBlock',
  'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem',
  'table', 'tableRow', 'tableCell', 'tableHeader',
  'horizontalRule', 'image', 'panel', 'htmlBlock', 'hardBreak',
]);

const SAFE_ATTRIBUTE_NAME = /^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)?$/;
const SAFE_URL_ATTRIBUTES = new Set(['href', 'src', 'cite', 'poster']);
const LINK_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

export interface DocumentCodecOptions {
  /** Sanitize helper used for htmlBlock payloads. */
  sanitize: (html: string) => string;
  /** Current owner document (jsdom in tests). */
  document: Document;
}

/**
 * Codec for the version 2 JSON document format.
 *
 * Version 2 adds link and text-style marks, image attributes, panels, task
 * items, colspan/rowspan-aware table cells, and custom blocks as `htmlBlock`
 * nodes. Version 1 documents are accepted and normalized.
 */
export class DocumentCodec {
  constructor(private readonly options: DocumentCodecOptions) {}

  /** Serialize the current content element into a version 2 document. */
  serialize(root: HTMLElement): EditorJSON {
    const content: NodeJSON[] = [];
    for (const child of Array.from(root.childNodes)) {
      const node = this._serializeNode(child);
      if (!node) continue;
      content.push(...(node.type === 'fragment' ? node.content ?? [] : [node]));
    }
    return { type: 'doc', version: JSON_DOCUMENT_VERSION, content };
  }

  /**
   * Validate and build a DOM fragment from a document. Returns null when the
   * input is not a document at all; unknown node types are normalized to
   * paragraphs so content is never silently dropped.
   */
  parse(input: unknown): DocumentFragment | null {
    const doc = this._normalizeDocument(input);
    if (!doc) return null;

    const fragment = this.options.document.createDocumentFragment();
    for (const node of doc.content) {
      const elements = this._buildBlock(node);
      for (const element of elements) fragment.appendChild(element);
    }
    return fragment;
  }

  // ── Serialization ────────────────────────────────────────

  private _serializeNode(node: Node): NodeJSON | null {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || '';
      return text ? { type: 'text', text } : null;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;

    const el = node as HTMLElement;
    const tag = el.tagName;

    if (tag === 'THEAD' || tag === 'TBODY' || tag === 'TFOOT') {
      return { type: 'fragment', content: this._serializeChildren(el) };
    }

    if (tag === 'BR') return { type: 'hardBreak' };

    if (TAG_MARK_MAP[tag] || tag === 'A' || this._isStyledSpan(el)) {
      return this._serializeInline(el);
    }

    switch (tag) {
      case 'P':
        return this._serializeBlock(el, 'paragraph');
      case 'H1':
      case 'H2':
      case 'H3':
      case 'H4':
      case 'H5':
      case 'H6':
        return this._serializeBlock(el, 'heading', { level: Number(tag[1]) });
      case 'BLOCKQUOTE':
        return this._serializeBlock(el, 'blockquote');
      case 'PRE':
        return this._serializeCodeBlock(el);
      case 'UL':
        return el.classList.contains('editkit-task-list') || el.getAttribute('data-type') === 'task'
          ? this._serializeBlock(el, 'taskList')
          : this._serializeBlock(el, 'bulletList');
      case 'OL':
        return this._serializeBlock(el, 'orderedList');
      case 'LI':
        return el.classList.contains('editkit-task-item') || el.hasAttribute('data-checked')
          ? this._serializeTaskItem(el)
          : this._serializeBlock(el, 'listItem');
      case 'TABLE':
        return this._serializeBlock(el, 'table');
      case 'TR':
        return this._serializeBlock(el, 'tableRow');
      case 'TD':
        return this._serializeBlock(el, 'tableCell');
      case 'TH':
        return this._serializeBlock(el, 'tableHeader');
      case 'HR':
        return { type: 'horizontalRule', attrs: this._serializeAttributes(el) };
      case 'IMG':
        return this._serializeImage(el);
      case 'DIV':
        if (el.classList.contains('editkit-panel')) return this._serializePanel(el);
        break;
      case 'FIGURE':
      case 'IFRAME':
      case 'VIDEO':
      case 'AUDIO':
        return this._serializeHtmlBlock(el);
    }

    if (this._isCustomBlock(el)) return this._serializeHtmlBlock(el);
    if (this._isInlineElement(tag)) return this._serializeInline(el);

    // Unknown block: keep its text content as a paragraph.
    return {
      type: 'paragraph',
      content: this._plainTextNodes(el),
    };
  }

  private _serializeBlock(
    el: HTMLElement,
    type: string,
    extraAttrs: Record<string, unknown> = {},
  ): NodeJSON {
    const node: NodeJSON = { type, ...(Object.keys(extraAttrs).length ? { attrs: { ...this._serializeAttributes(el), ...extraAttrs } } : {}) };
    if (!node.attrs) {
      const attrs = this._serializeAttributes(el);
      if (Object.keys(attrs).length) node.attrs = attrs;
    }
    const content = this._serializeChildren(el);
    if (content.length) node.content = content;
    return node;
  }

  private _serializeChildren(el: Element): NodeJSON[] {
    const content: NodeJSON[] = [];
    for (const child of Array.from(el.childNodes)) {
      const node = this._serializeNode(child);
      if (!node) continue;
      content.push(...(node.type === 'fragment' ? node.content ?? [] : [node]));
    }
    return content;
  }

  private _serializeInline(el: HTMLElement): NodeJSON {
    const marks: MarkJSON[] = [];

    const markType = TAG_MARK_MAP[el.tagName];
    if (markType) marks.push({ type: markType });
    if (el.tagName === 'A') {
      const href = el.getAttribute('href') || '';
      if (href) {
        marks.push({
          type: 'link',
          attrs: {
            href,
            target: el.getAttribute('target') || undefined,
            rel: el.getAttribute('rel') || undefined,
          },
        });
      }
    }
    if (this._isStyledSpan(el)) {
      const style = el.getAttribute('style');
      if (style) marks.push({ type: 'textStyle', attrs: { style } });
    }

    const content = this._serializeChildren(el);
    if (!marks.length) {
      return content.length === 1 ? content[0] : { type: 'fragment', content };
    }

    for (const child of content) {
      if (child.type === 'text') {
        child.marks = [...(child.marks ?? []), ...marks];
      }
    }

    return content.length === 1 ? content[0] : { type: 'fragment', content };
  }

  private _serializeCodeBlock(el: HTMLElement): NodeJSON {
    const code = el.querySelector(':scope > code');
    const text = (code ?? el).textContent || '';
    const attrs = this._serializeAttributes(el);
    const language = el.getAttribute('data-language') || code?.getAttribute('data-language') || undefined;
    if (language) attrs.language = language;
    attrs.hasCodeChild = Boolean(code);
    return {
      type: 'codeBlock',
      attrs,
      ...(text ? { content: [{ type: 'text', text }] } : {}),
    };
  }

  private _serializeTaskItem(el: HTMLElement): NodeJSON {
    const checkbox = el.querySelector(':scope > input[type="checkbox"]') as HTMLInputElement | null;
    const body = el.querySelector(':scope > span') ?? el;
    const content = this._serializeChildren(body);
    const attrs = this._serializeAttributes(el);
    attrs.checked = Boolean(checkbox?.checked || el.classList.contains('editkit-task-done'));
    return { type: 'taskItem', attrs, ...(content.length ? { content } : {}) };
  }

  private _serializeImage(el: HTMLElement): NodeJSON {
    const attrs = this._serializeAttributes(el);
    for (const name of ['src', 'alt', 'title', 'width', 'height']) {
      const value = el.getAttribute(name);
      if (value !== null) attrs[name] = value;
    }
    return { type: 'image', attrs };
  }

  private _serializePanel(el: HTMLElement): NodeJSON {
    const body = el.querySelector(':scope > .editkit-panel-body') as HTMLElement | null;
    const classType = Array.from(el.classList).find(name => name.startsWith('editkit-panel--'))?.slice('editkit-panel--'.length);
    const type = (classType || el.getAttribute('data-panel-type') || 'info') as PanelType;
    const attrs = this._serializeAttributes(el);
    const content = body ? this._serializeChildren(body) : [];
    return { type: 'panel', attrs: { ...attrs, panelType: type }, ...(content.length ? { content } : {}) };
  }

  private _serializeHtmlBlock(el: HTMLElement): NodeJSON {
    const html = this.options.sanitize(el.outerHTML);
    return { type: 'htmlBlock', attrs: { html } };
  }

  private _serializeAttributes(el: HTMLElement): Record<string, unknown> {
    const attrs: Record<string, unknown> = {};
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'contenteditable' || name === 'spellcheck') continue;
      if (name === 'data-editkit-runtime-attrs' || name === 'data-editkit-transient') continue;
      if (name === 'class' && !attr.value.trim()) continue;
      attrs[name] = attr.value;
    }
    return attrs;
  }

  private _plainTextNodes(el: Element): NodeJSON[] {
    const text = el.textContent || '';
    return text ? [{ type: 'text', text }] : [];
  }

  private _isStyledSpan(el: HTMLElement): boolean {
    return el.tagName === 'SPAN' && Boolean(el.getAttribute('style'));
  }

  private _isInlineElement(tag: string): boolean {
    return ['SPAN', 'B', 'I', 'U', 'S', 'STRIKE', 'DEL', 'CODE', 'KBD', 'SUB', 'SUP', 'STRONG', 'EM', 'A', 'MARK'].includes(tag);
  }

  private _isCustomBlock(el: HTMLElement): boolean {
    if (el.classList.length && Array.from(el.classList).some(name => name.startsWith('editkit-'))) {
      return true;
    }
    return ['data-editkit-block', 'data-editkit-chart', 'data-math'].some(name => el.hasAttribute(name));
  }

  // ── Parsing ──────────────────────────────────────────────

  private _normalizeDocument(input: unknown): EditorJSON | null {
    if (!input || typeof input !== 'object') return null;
    const candidate = input as Partial<EditorJSON>;
    if (candidate.type !== 'doc' || !Array.isArray(candidate.content)) return null;

    const content: NodeJSON[] = [];
    for (const node of candidate.content) {
      content.push(...this._normalizeBlock(node));
    }
    return { type: 'doc', version: JSON_DOCUMENT_VERSION, content };
  }

  private _normalizeBlock(input: unknown): NodeJSON[] {
    if (!input || typeof input !== 'object') return [];
    const node = input as NodeJSON & { content?: unknown[] };

    if (node.type === 'text') {
      return typeof (node as any).text === 'string'
        ? [{ type: 'text', text: (node as any).text, marks: this._normalizeMarks((node as any).marks) }]
        : [];
    }
    if (node.type === 'fragment') {
      return Array.isArray(node.content) ? node.content.flatMap(child => this._normalizeBlock(child)) : [];
    }
    if (node.type === 'hardBreak') return [{ type: 'hardBreak' }];

    if (typeof node.type === 'string' && BLOCK_NODE_TYPES.has(node.type)) {
      const attrs = this._normalizeAttrs(node.attrs);
      const content = Array.isArray(node.content)
        ? node.content.flatMap(child => this._normalizeBlock(child))
        : [];
      return [{ type: node.type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) }];
    }

    // Unknown node type: keep its text as a paragraph.
    const text = this._collectText(input);
    return [{ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }];
  }

  private _normalizeMarks(input: unknown): MarkJSON[] | undefined {
    if (!Array.isArray(input)) return undefined;
    const marks: MarkJSON[] = [];
    for (const mark of input) {
      if (!mark || typeof mark !== 'object') continue;
      const candidate = mark as MarkJSON;
      if (typeof candidate.type !== 'string') continue;
      const attrs = this._normalizeAttrs(candidate.attrs);
      marks.push({ type: candidate.type, ...(attrs ? { attrs } : {}) });
    }
    return marks.length ? marks : undefined;
  }

  private _normalizeAttrs(input: unknown): Record<string, unknown> | undefined {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
    const attrs: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      const name = key.toLowerCase();
      if (!SAFE_ATTRIBUTE_NAME.test(name) || name.startsWith('on')) continue;
      if (name === 'contenteditable' || name === 'spellcheck' || name === 'srcdoc' || name === 'srcset') continue;
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        attrs[name] = value;
      }
    }
    return Object.keys(attrs).length ? attrs : undefined;
  }

  private _collectText(input: unknown): string {
    if (!input || typeof input !== 'object') return '';
    const node = input as { text?: unknown; content?: unknown[] };
    let text = typeof node.text === 'string' ? node.text : '';
    if (Array.isArray(node.content)) {
      text += node.content.map(child => this._collectText(child)).join('');
    }
    return text;
  }

  private _buildBlock(node: NodeJSON): Element[] {
    const doc = this.options.document;
    switch (node.type) {
      case 'paragraph': return [this._buildContainer(doc.createElement('p'), node)];
      case 'heading': {
        const level = Number(node.attrs?.level);
        const tag = `H${level >= 1 && level <= 6 ? level : 2}`;
        return [this._buildContainer(doc.createElement(tag), node)];
      }
      case 'blockquote': return [this._buildContainer(doc.createElement('blockquote'), node)];
      case 'codeBlock': return [this._buildCodeBlock(doc, node)];
      case 'bulletList': return [this._buildContainer(doc.createElement('ul'), node)];
      case 'orderedList': return [this._buildContainer(doc.createElement('ol'), node)];
      case 'taskList': {
        const list = doc.createElement('ul');
        list.classList.add('editkit-task-list');
        this._applyAttributes(list, node.attrs);
        for (const child of node.content ?? []) {
          if (child.type === 'taskItem') {
            list.appendChild(this._buildTaskItem(doc, child));
          } else if (child.type === 'listItem') {
            list.appendChild(this._buildTaskItem(doc, { type: 'taskItem', content: child.content ?? [] }));
          } else {
            list.appendChild(this._buildTaskItem(doc, { type: 'taskItem', content: [child] }));
          }
        }
        return [list];
      }
      case 'listItem': return [this._buildListItem(doc, node)];
      case 'taskItem': return [this._buildTaskItem(doc, node)];
      case 'table': return [this._buildTable(doc, node)];
      case 'tableRow':
      case 'tableCell':
      case 'tableHeader':
        return [this._buildTableCellLike(doc, node)];
      case 'horizontalRule': {
        const hr = doc.createElement('hr');
        this._applyAttributes(hr, node.attrs);
        return [hr];
      }
      case 'image': return [this._buildImage(doc, node)];
      case 'panel': return [this._buildPanel(doc, node)];
      case 'htmlBlock': return this._buildHtmlBlock(doc, node);
      default: {
        const text = this._collectText(node);
        const p = doc.createElement('p');
        if (text) p.textContent = text;
        return [p];
      }
    }
  }

  private _buildContainer(el: HTMLElement, node: NodeJSON): HTMLElement {
    this._applyAttributes(el, node.attrs);
    this._appendInlineContent(el, node.content ?? []);
    return el;
  }

  private _buildListItem(doc: Document, node: NodeJSON): HTMLElement {
    const li = doc.createElement('li');
    this._applyAttributes(li, node.attrs);
    this._appendInlineContent(li, node.content ?? []);
    return li;
  }

  private _buildTaskItem(doc: Document, node: NodeJSON): HTMLElement {
    const li = doc.createElement('li');
    li.classList.add('editkit-task-item');
    if (node.attrs?.checked) li.classList.add('editkit-task-done');
    this._applyAttributes(li, node.attrs, ['class', 'checked']);

    const checkbox = doc.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.classList.add('editkit-task-checkbox');
    if (node.attrs?.checked) checkbox.checked = true;

    const body = doc.createElement('span');
    this._appendInlineContent(body, node.content ?? []);

    li.appendChild(checkbox);
    li.appendChild(body);
    return li;
  }

  private _buildCodeBlock(doc: Document, node: NodeJSON): HTMLElement {
    const pre = doc.createElement('pre');
    this._applyAttributes(pre, node.attrs, ['language', 'hasCodeChild']);
    const text = this._collectText(node);
    if (node.attrs?.language) pre.setAttribute('data-language', String(node.attrs.language));
    if (node.attrs?.hasCodeChild) {
      const code = doc.createElement('code');
      if (node.attrs?.language) code.setAttribute('data-language', String(node.attrs.language));
      code.textContent = text;
      pre.appendChild(code);
    } else {
      pre.textContent = text;
    }
    return pre;
  }

  private _buildImage(doc: Document, node: NodeJSON): HTMLImageElement {
    const img = doc.createElement('img');
    this._applyAttributes(img, node.attrs);
    return img;
  }

  private _buildPanel(doc: Document, node: NodeJSON): HTMLElement {
    const type = (typeof node.attrs?.panelType === 'string' ? node.attrs.panelType : 'info') as PanelType;
    const panel = doc.createElement('div');
    panel.classList.add('editkit-panel', `editkit-panel--${type}`);
    this._applyAttributes(panel, node.attrs, ['panelType']);

    const body = doc.createElement('div');
    body.classList.add('editkit-panel-body');
    for (const child of node.content ?? []) {
      for (const element of this._buildBlock(child)) body.appendChild(element);
    }
    panel.appendChild(body);
    return panel;
  }

  private _buildTable(doc: Document, node: NodeJSON): HTMLTableElement {
    const table = doc.createElement('table');
    this._applyAttributes(table, node.attrs);
    for (const child of node.content ?? []) {
      if (child.type === 'tableRow') {
        table.appendChild(this._buildTableCellLike(doc, child));
      }
    }
    return table;
  }

  private _buildTableCellLike(doc: Document, node: NodeJSON): HTMLElement {
    const tag = node.type === 'tableHeader' ? 'th' : node.type === 'tableRow' ? 'tr' : 'td';
    const el = doc.createElement(tag);
    this._applyAttributes(el, node.attrs);
    if (tag === 'tr') {
      for (const child of node.content ?? []) {
        if (child.type === 'tableCell' || child.type === 'tableHeader') {
          el.appendChild(this._buildTableCellLike(doc, child));
        }
      }
    } else {
      this._appendInlineContent(el, node.content ?? []);
    }
    return el;
  }

  private _buildHtmlBlock(doc: Document, node: NodeJSON): Element[] {
    const html = typeof node.attrs?.html === 'string' ? node.attrs.html : '';
    if (!html) return [];
    const safe = this.options.sanitize(html);
    const template = doc.createElement('template');
    template.innerHTML = safe;
    return Array.from(template.content.children);
  }

  private _appendInlineContent(parent: Element, content: NodeJSON[]): void {
    for (const child of content) {
      if (child.type === 'text') {
        parent.appendChild(this._buildTextNode(child));
      } else if (child.type === 'hardBreak') {
        parent.appendChild(this.options.document.createElement('br'));
      } else if (child.type === 'fragment') {
        this._appendInlineContent(parent, child.content ?? []);
      } else if (child.type === 'htmlBlock') {
        for (const element of this._buildHtmlBlock(this.options.document, child)) {
          parent.appendChild(element);
        }
      } else {
        parent.appendChild(this._buildContainer(this.options.document.createElement('span'), child));
      }
    }
  }

  private _buildTextNode(node: NodeJSON): Node {
    let current: Node = this.options.document.createTextNode(node.text || '');
    for (const mark of node.marks ?? []) {
      const wrapper = this._buildMark(mark, current);
      if (wrapper) current = wrapper;
    }
    return current;
  }

  private _buildMark(mark: MarkJSON, child: Node): Node | null {
    const doc = this.options.document;
    const tag = MARK_TAG_MAP[mark.type];
    if (tag) {
      const el = doc.createElement(tag);
      el.appendChild(child);
      return el;
    }
    if (mark.type === 'link') {
      const a = doc.createElement('a');
      const href = typeof mark.attrs?.href === 'string' ? mark.attrs.href : '';
      if (!href || !this._isSafeURL(href, 'link')) return child;
      a.setAttribute('href', href);
      if (mark.attrs?.target === '_blank' || mark.attrs?.target === '_self') {
        a.setAttribute('target', mark.attrs.target);
        if (mark.attrs.target === '_blank') a.setAttribute('rel', 'noopener noreferrer');
      }
      a.appendChild(child);
      return a;
    }
    if (mark.type === 'textStyle') {
      const style = typeof mark.attrs?.style === 'string' ? mark.attrs.style : '';
      if (!style) return child;
      const span = doc.createElement('span');
      span.setAttribute('style', style);
      span.appendChild(child);
      return span;
    }
    return child;
  }

  private _applyAttributes(
    el: Element,
    attrs: Record<string, unknown> | undefined,
    skip: string[] = [],
  ): void {
    if (!attrs) return;
    for (const [key, raw] of Object.entries(attrs)) {
      const name = key.toLowerCase();
      if (skip.includes(name) || !SAFE_ATTRIBUTE_NAME.test(name) || name.startsWith('on')) continue;
      if (name === 'contenteditable' || name === 'spellcheck' || name === 'srcdoc' || name === 'srcset') continue;
      const value = String(raw);
      if (SAFE_URL_ATTRIBUTES.has(name)) {
        if (!this._isSafeURL(value, name === 'href' ? 'link' : 'image')) continue;
      }
      try {
        el.setAttribute(name, value);
      } catch {
        // Malformed attribute names are ignored.
      }
    }
  }

  private _isSafeURL(value: string, kind: 'link' | 'image'): boolean {
    const compact = value.trim().replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
    const scheme = compact.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
    if (!scheme) return true;
    if (kind === 'link') return LINK_SCHEMES.has(scheme);
    return ['http', 'https', 'blob'].includes(scheme) || /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(compact);
  }

  /** Escape a text value for callers that need an HTML string (used by exports). */
  escape(text: string): string {
    return escapeHTML(text);
  }
}
