// ============================================================
// EditKit — Core Editor Engine
// Built from scratch. Only runtime dependency: DOMPurify (HTML sanitization).
// ============================================================

import { EventEmitter } from './events';
import { ExtensionManager, Extension } from './Extension';
import type { CustomToolbarItem } from './Extension';
import { resolveSanitizer, type Sanitizer } from './sanitize';
import type {
  EditKitConfig,
  EditKitEvents,
  EditorStats,
  EditorJSON,
  SavedSelection,
  HistoryEntry,
  TextAlign,
  HeadingLevel,
  TableOptions,
  TableCellInfo,
  TableBorderOptions,
  TableHorizontalAlign,
  TableVerticalAlign,
  BulletListStyle,
  NumberedListStyle,
  PanelType,
  DividerOptions,
} from './types';
import { resolveTranslations, type TranslationDictionary } from './i18n';

import { HistoryManager } from './history/HistoryManager';
import { DocumentCodec } from './json/DocumentCodec';
import { InlineFormattingCommands } from './commands/InlineFormattingCommands';
import { BlockCommands } from './commands/BlockCommands';
import { TableCommands } from './commands/TableCommands';
import { InsertCommands } from './commands/InsertCommands';
import type { CommandContext } from './commands/CommandContext';
import { MARK_TAG_MAP, TABLE_LAYOUT_TAGS } from './internal/constants';
import { matchBlockShortcut, matchInlineShortcut } from './internal/MarkdownShortcuts';
import {
  captureSelection,
  cloneSerializableContent,
  hasSerializableRuntimeState,
  escapeHTML,
  findClosestBlock,
  focusElementContents,
  getSelectedBlocks,
  normalizeSafeURL,
  restoreSelection,
} from './internal/dom';

/** Public builder returned by `editor.chain()`. */
export interface CommandChain {
  focus(position?: 'start' | 'end' | 'all'): CommandChain;
  run(): boolean;
  bold(): CommandChain;
  italic(): CommandChain;
  underline(): CommandChain;
  strikethrough(): CommandChain;
  subscript(): CommandChain;
  superscript(): CommandChain;
  paragraph(): CommandChain;
  heading(level: HeadingLevel): CommandChain;
  blockquote(): CommandChain;
  codeBlock(): CommandChain;
  bulletList(style?: BulletListStyle): CommandChain;
  orderedList(style?: NumberedListStyle): CommandChain;
  taskList(): CommandChain;
  setTextAlign(alignment: TextAlign): CommandChain;
  setTextDirection(direction: 'ltr' | 'rtl' | 'auto'): CommandChain;
  setParagraphSpacing(position: 'before' | 'after', spacing?: string | number): CommandChain;
  setLink(opts: { url: string; target?: string }): CommandChain;
  unsetLink(): CommandChain;
  insertText(text: string): CommandChain;
  insertImage(opts: { src: string; alt?: string; title?: string; width?: string; height?: string }): CommandChain;
  [command: string]: any;
}

const NON_CHAINABLE_COMMANDS = new Set([
  'getFontSize', 'getFontFamily', 'getLineHeight', 'getActiveBlock',
  'undo', 'redo', 'selectAll', 'clearContent', 'clearAll',
]);

const TRANSACTIONAL_COMMANDS = new Set([
  'bold', 'italic', 'underline', 'strikethrough', 'code', 'keyboardInput',
  'subscript', 'superscript', 'setFontFamily', 'setFontSize',
  'increaseFontSize', 'decreaseFontSize', 'setTextColor', 'setHighlight',
  'removeTextColor', 'removeHighlight', 'paragraph', 'heading', 'blockquote',
  'codeBlock', 'horizontalRule', 'bulletList', 'orderedList', 'taskList',
  'indent', 'outdent', 'alignLeft', 'alignCenter', 'alignRight',
  'alignJustify', 'setTextAlign', 'setTextDirection', 'setLineHeight',
  'setParagraphSpacing',
  'insertTable', 'deleteTable', 'addRowAbove', 'addRowBelow', 'deleteRow',
  'addColumnLeft', 'addColumnRight', 'deleteColumn', 'toggleHeaderRow',
  'toggleHeaderColumn', 'setCellBackground', 'setTableBorderColor',
  'setTableBorder', 'toggleTableFullWidth', 'setTableFullWidth',
  'setTableAlignment', 'setCellAlignment', 'setOddRowStriping',
  'insertParagraphAboveTable', 'insertParagraphBelowTable', 'setColumnWidth',
  'mergeCells', 'splitCell', 'duplicateRow', 'duplicateColumn', 'setCellPadding',
  'clearCells', 'pasteTableData',
  'insertImage', 'setLink', 'unsetLink', 'insertMath', 'insertPanel',
  'insertCallout', 'insertDivider', 'insertCustomDivider', 'clearFormatting',
]);

// ════════════════════════════════════════════════════════════════
// ██╗   ██╗███████╗██╗     ██╗      ██████╗ ██████╗  █████╗
// ██║   ██║██╔════╝██║     ██║     ██╔═══██╗██╔══██╗██╔══██╗
// ██║   ██║█████╗  ██║     ██║     ██║   ██║██████╔╝███████║
// ╚██╗ ██╔╝██╔══╝  ██║     ██║     ██║   ██║██╔══██╗██╔══██║
//  ╚████╔╝ ███████╗███████╗███████╗╚██████╔╝██║  ██║██║  ██║
//   ╚═══╝  ╚══════╝╚══════╝╚══════╝ ╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═╝
// ════════════════════════════════════════════════════════════════

export class EditKitEditor extends EventEmitter<EditKitEvents> {
  /** The root container element (.editkit) */
  readonly root: HTMLElement;
  /** The contenteditable element (.editkit-content) */
  readonly contentEl: HTMLElement;
  /** Extension & Plugin Manager */
  readonly extensionManager: ExtensionManager;

  readonly config: Readonly<EditKitConfig>;
  private _config: EditKitConfig;
  private _history: HistoryManager;
  private _isComposing: boolean = false;
  private _isMounted: boolean = false;
  private _historyDebounce: ReturnType<typeof setTimeout> | null = null;
  private _selectionChangeHandler: (() => void) | null = null;
  private _isDestroyed: boolean = false;
  private _lastActiveTableCell: TableCellInfo | null = null;
  private _lastActiveTable: HTMLTableElement | null = null;
  private _lastActiveCell: HTMLTableCellElement | null = null;
  private _currentFontSize: number = 14;
  private _currentFontFamily: string = 'DM Sans';
  private _currentLineHeight: string = '1.5';
  private _sanitizer: Sanitizer | null = null;
  private _internalDrag: boolean = false;
  private readonly _codec: DocumentCodec;
  private readonly _inlineCommands: InlineFormattingCommands;
  private readonly _blockCommands: BlockCommands;
  private readonly _tableCommands: TableCommands;
  private readonly _insertCommands: InsertCommands;
  private readonly _commandContext: CommandContext;
  private _transactionDepth: number = 0;
  private _transactionSteps: number = 0;
  private _locale: string;
  private _translations: TranslationDictionary;

  constructor(config: EditKitConfig = {}) {
    super();
    this._config = {
      editable: true,
      theme: 'dark',
      locale: 'en',
      placeholder: 'Start writing or type "/" for commands...',
      autofocus: false,
      historyDepth: 100,
      defaultFontFamily: 'DM Sans',
      defaultFontSize: 14,
      ...config,
    };

    this.config = this._config;
    this._locale = this._config.locale || 'en';
    this._translations = resolveTranslations(this._locale, this._config.translations);
    this._sanitizer = resolveSanitizer(this._config.sanitize);
    this._codec = new DocumentCodec({
      document,
      sanitize: html => this.sanitize(html),
    });
    this._currentFontSize = this._config.defaultFontSize || 14;
    this._currentFontFamily = this._config.defaultFontFamily || 'DM Sans';
    this._history = new HistoryManager(this._config.historyDepth);


    // ── Create DOM ──
    this.root = document.createElement('div');
    this.root.classList.add('editkit');
    this.root.setAttribute('data-editkit', '');
    this.root.setAttribute('data-editkit-theme', this._config.theme!);

    this.contentEl = document.createElement('div');
    this.contentEl.classList.add('editkit-content');
    this.contentEl.setAttribute('contenteditable', String(this._config.editable));
    this.contentEl.setAttribute('role', 'textbox');
    this.contentEl.setAttribute('aria-multiline', 'true');
    this.contentEl.setAttribute('aria-label', this.t('editor.label', 'Rich text editor'));
    this.contentEl.setAttribute('spellcheck', 'true');
    this.contentEl.setAttribute('data-placeholder', this._config.placeholder!);
    if (this._config.direction) this.contentEl.setAttribute('dir', this._config.direction);

    // Apply default font settings
    this.contentEl.style.fontFamily = `"${this._currentFontFamily}", -apple-system, sans-serif`;
    this.contentEl.style.fontSize = `${this._currentFontSize}px`;

    // Set initial content
    if (this._config.content) {
      this._setContentHTML(this._config.content);
    } else {
      this._setHTML(this.contentEl, '<p><br></p>');
      this.contentEl.classList.add('editkit-content--empty');
    }

    this.root.appendChild(this.contentEl);

    // Command services need the content element to exist.
    this._commandContext = this._createCommandContext();
    this._inlineCommands = new InlineFormattingCommands(this._commandContext);
    this._blockCommands = new BlockCommands(this._commandContext);
    this._tableCommands = new TableCommands(this._commandContext);
    this._insertCommands = new InsertCommands(this._commandContext);
    this._wrapCommandsInTransactions();

    // ── Extension Manager ──
    this.extensionManager = new ExtensionManager(this, this._config.extensions || []);

    // ── Set up event listeners ──
    this._setupListeners();

    // ── Save initial history state ──
    this._saveHistory();

    // ── Auto-mount if element provided ──
    if (this._config.element) {
      const el = typeof this._config.element === 'string'
        ? document.querySelector(this._config.element) as HTMLElement
        : this._config.element;
      if (el) this.mount(el);
    }
  }

  // ═══════════════════════════════════════════
  // Public: Mount / Destroy
  // ═══════════════════════════════════════════

  /** Mount the editor into a container element */
  mount(container: HTMLElement): void {
    if (this._isMounted) return;
    container.appendChild(this.root);
    this._isMounted = true;

    if (this._config.autofocus) {
      requestAnimationFrame(() => this.focus('end'));
    }

    this.emit('create', { editor: this });
    this._config.onCreate?.(this);
  }

  /** Destroy the editor and clean up */
  destroy(): void {
    if (this._isDestroyed) return;
    this._isDestroyed = true;
    if (this._historyDebounce) {
      clearTimeout(this._historyDebounce);
      this._historyDebounce = null;
    }
    this.emit('destroy', { editor: this });
    this.extensionManager.emitDestroy();
    if (this._selectionChangeHandler) {
      document.removeEventListener('selectionchange', this._selectionChangeHandler);
    }
    this.root.remove();
    this.removeAllListeners();
    this._isMounted = false;
  }

  // ═══════════════════════════════════════════
  // Public: Content Access
  // ═══════════════════════════════════════════

  /** Sanitize HTML with this editor's policy (returns the input unchanged when `sanitize: false`). */
  sanitize(html: string): string {
    return this._sanitizer ? this._sanitizer(html) : html;
  }

  /** Return the current serializable selection for collaboration awareness. */
  getSelection(): SavedSelection | null {
    return captureSelection(this.contentEl);
  }

  /** Get editor content as HTML string */
  getHTML(): string {
    // The normal document has no runtime-only nodes or attributes. Avoiding a
    // clone here removes a full-document traversal from every read while
    // retaining the clone path whenever UI state needs to be stripped.
    return hasSerializableRuntimeState(this.contentEl)
      ? cloneSerializableContent(this.contentEl).innerHTML
      : this.contentEl.innerHTML;
  }

  /** Get editor content as JSON document */
  getJSON(): EditorJSON {
    return this._codec.serialize(cloneSerializableContent(this.contentEl));
  }

  /**
   * Replace the document from a versioned JSON document (output of
   * `getJSON()` or any version 1/2 document). Unknown nodes become
   * paragraphs; invalid input is reported via the `contentError` event.
   */
  setJSON(doc: EditorJSON | unknown): void {
    let fragment: DocumentFragment | null = null;
    try {
      fragment = this._codec.parse(doc);
    } catch (error) {
      this.emit('contentError', {
        editor: this,
        message: 'Invalid document JSON',
        error,
      });
      return;
    }

    if (!fragment) {
      this.emit('contentError', {
        editor: this,
        message: 'Expected a versioned document object with type "doc" and a content array',
      });
      return;
    }

    const container = document.createElement('div');
    container.appendChild(fragment);
    const html = container.innerHTML || '<p><br></p>';

    this.transact(() => {
      this._setContentHTML(html);
      if (!this.contentEl.firstChild) this._setHTML(this.contentEl, '<p><br></p>');
      this.emit('contentSet', { editor: this });
    });
  }

  /** Get plain text content */
  getText(): string {
    return (this.contentEl.innerText || '').trim();
  }

  /** Word, character, paragraph and reading-time statistics. */
  getStats(): EditorStats {
    const clone = cloneSerializableContent(this.contentEl);
    const blocks = Array.from(clone.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,pre'));
    const text = (blocks.length ? blocks.map(block => block.textContent || '').join(' ') : clone.textContent || '').replace(/\u200b/g, '');
    const Segmenter = (globalThis as typeof globalThis & { Intl: typeof Intl & { Segmenter?: any } }).Intl.Segmenter;
    let words = 0;
    if (Segmenter) {
      const segmenter = new Segmenter(undefined, { granularity: 'word' });
      for (const part of segmenter.segment(text)) {
        if (part.isWordLike) words++;
      }
    } else {
      words = (text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []).length;
    }

    return {
      words,
      characters: text.length,
      charactersWithoutSpaces: text.replace(/\s/g, '').length,
      paragraphs: clone.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,pre').length,
      readingTimeMinutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / 200)),
    };
  }

  /** Toolbar items supplied directly or by registered extensions. */
  getToolbarItems(): CustomToolbarItem[] {
    return [
      ...(this._config.customToolbarItems || []),
      ...this.extensionManager.getAllToolbarItems(),
    ];
  }

  /**
   * Replace the document. The HTML is sanitized with the editor's `sanitize`
   * policy (on by default) before it touches the DOM.
   */
  setContent(html: string, emitUpdate: boolean = true): void {
    this._flushPendingHistory();
    const savedSelection = captureSelection(this.contentEl);
    this._history.updateCurrentSelection(savedSelection);
    this._setContentHTML(html || '<p><br></p>');
    if (!this.contentEl.firstChild) this._setHTML(this.contentEl, '<p><br></p>');
    restoreSelection(this.contentEl, savedSelection);
    this.emit('contentSet', { editor: this });
    this._saveHistory();
    if (emitUpdate) this._emitUpdate();
  }

  /** Clear all content */
  clearContent(emitUpdate: boolean = true): void {
    this._flushPendingHistory();
    this.contentEl.classList.remove('editkit-content--empty');
    this._setHTML(this.contentEl, '<p><br></p>');
    this._saveHistory();
    // Force DOM reflow to restart CSS reveal animation
    void this.contentEl.offsetWidth;
    this.contentEl.classList.add('editkit-content--empty');
    this.focus('start');
    if (emitUpdate) {
      this.emit('update', { editor: this });
      this.extensionManager.emitUpdate();
      this._config.onUpdate?.(this);
    }
  }

  /** Check if editor content is empty */
  get isEmpty(): boolean {
    if (this.contentEl.querySelector('table, img, hr, .editkit-columns-container, .editkit-faq-block, .editkit-button-block, .editkit-pull-quote, .editkit-section-heading-block, .editkit-hero-banner, .editkit-hero-pattern, .editkit-feature-row, .editkit-cta-band, .editkit-cta-band-pattern, .editkit-cta-band-card, .editkit-panel, .editkit-grid, .editkit-math-block, .editkit-signature-wrap, pre, blockquote, ul, ol, iframe, video, audio')) {
      return false;
    }
    const text = (this.contentEl.textContent || this.contentEl.innerText || '').replace(/[\u200B\u00A0\s]/g, '').trim();
    return !text || text === '';
  }

  /**
   * Run a group of DOM mutations as one undo step and one update event.
   * Pending debounced typing is committed first, so typing never merges with
   * a programmatic command in the history stack.
   */
  transact<T>(fn: () => T): T {
    if (this._transactionDepth > 0) {
      this._transactionSteps++;
      return fn();
    }

    this._flushPendingHistory();
    this._history.updateCurrentSelection(captureSelection(this.contentEl));
    this._transactionDepth = 1;
    this._transactionSteps = 0;
    try {
      return fn();
    } catch (error) {
      this.emit('contentError', {
        editor: this,
        message: error instanceof Error ? error.message : 'Transaction failed',
        error,
      });
      throw error;
    } finally {
      this._transactionDepth = 0;
      const steps = this._transactionSteps;
      this._transactionSteps = 0;
      this._saveHistory();
      this._emitUpdate();
      this.emit('transaction', { editor: this, steps });
    }
  }

  /** Chain multiple commands into a single transaction. */
  chain(): CommandChain {
    const steps: Array<() => unknown> = [];
    const builder: CommandChain = {
      focus: (position) => {
        steps.push(() => this.focus(position));
        return builder;
      },
      run: () => this.transact(() => {
        for (const step of steps) step();
        return true;
      }),
    } as CommandChain;

    for (const [name, command] of Object.entries(this.commands)) {
      if (typeof command !== 'function') continue;
      if (NON_CHAINABLE_COMMANDS.has(name)) continue;
      (builder as any)[name] = (...args: unknown[]) => {
        steps.push(() => (command as (...a: unknown[]) => unknown)(...args));
        return builder;
      };
    }

    return builder;
  }

  /** Insert a custom block element at the current selection or replace empty editor */
  insertBlockNode(node: HTMLElement): void {
    this.transact(() => this._insertBlockNode(node));
  }

  private _insertBlockNode(node: HTMLElement): void {
    const contentEl = this.contentEl;
    contentEl.classList.remove('editkit-content--empty');

    const p = document.createElement('p');
    this._setHTML(p, '<br>');

    const frag = document.createDocumentFragment();
    frag.appendChild(node);
    frag.appendChild(p);

    if (this.isEmpty) {
      this._setHTML(contentEl, '');
      contentEl.appendChild(frag);
    } else {
      const block = this.commands.getActiveBlock?.() || null;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && contentEl.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        // If current block is just an empty paragraph, replace it
        const anchorEl = sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode?.parentElement;
        const currentP = anchorEl?.closest('p');
        if (currentP && currentP.parentNode && (!currentP.textContent || currentP.textContent.trim() === '')) {
          currentP.parentNode.insertBefore(frag, currentP);
          currentP.remove();
        } else {
          range.collapse(false);
          range.insertNode(frag);
        }
      } else if (block && block !== contentEl && contentEl.contains(block) && block.parentNode) {
        block.parentNode.insertBefore(frag, block.nextSibling);
      } else {
        contentEl.appendChild(frag);
      }
    }

  }

  // ═══════════════════════════════════════════
  // Public: Focus / Blur / Editable
  // ═══════════════════════════════════════════

  focus(position?: 'start' | 'end' | 'all'): void {
    this.contentEl.focus();
    if (position === 'end') {
      this._moveCursorToEnd();
    } else if (position === 'start') {
      this._moveCursorToStart();
    } else if (position === 'all') {
      this._selectAll();
    }
  }

  blur(): void {
    this.contentEl.blur();
  }

  get isFocused(): boolean {
    return document.activeElement === this.contentEl || this.contentEl.contains(document.activeElement);
  }

  setEditable(editable: boolean): void {
    this._config.editable = editable;
    this.contentEl.setAttribute('contenteditable', String(editable));
  }

  get isEditable(): boolean {
    return this._config.editable ?? true;
  }

  // ═══════════════════════════════════════════
  // Public: Theme
  // ═══════════════════════════════════════════

  setTheme(theme: 'light' | 'dark' | 'system'): void {
    this._config.theme = theme;
    if (theme === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      this.root.setAttribute('data-editkit-theme', prefersDark ? 'dark' : 'light');
    } else {
      this.root.setAttribute('data-editkit-theme', theme);
    }
  }

  getTheme(): string {
    return this._config.theme || 'dark';
  }

  // ═══════════════════════════════════════════
  // Public: Locale and translations
  // ═══════════════════════════════════════════

  getLocale(): string {
    return this._locale;
  }

  t(key: string, fallback?: string): string {
    return this._translations[key] ?? fallback ?? key;
  }

  setLocale(locale: string, translations?: TranslationDictionary): void {
    this._locale = locale || 'en';
    this._config.locale = this._locale;
    if (translations) this._config.translations = translations;
    this._translations = resolveTranslations(this._locale, translations ?? this._config.translations);
    this.contentEl.setAttribute('aria-label', this.t('editor.label', 'Rich text editor'));
    this.emit('localeChange', { editor: this, locale: this._locale });
  }

  // ═══════════════════════════════════════════
  // Public: Commands
  // ═══════════════════════════════════════════

  readonly commands = {
    // ── Inline Formatting ──
    bold: () => this._inlineCommands.toggle('bold'),
    italic: () => this._inlineCommands.toggle('italic'),
    underline: () => this._inlineCommands.toggle('underline'),
    strikethrough: () => this._inlineCommands.toggle('strikethrough'),
    code: () => this._inlineCommands.toggleTag('CODE'),
    keyboardInput: () => this._inlineCommands.toggleTag('KBD'),
    subscript: () => this._inlineCommands.toggle('subscript'),
    superscript: () => this._inlineCommands.toggle('superscript'),

    // ── Typography & Font ──
    setFontFamily: (family: string) => this._inlineCommands.setFontFamily(family),
    setFontSize: (sizeInPx: number) => this._inlineCommands.setFontSize(sizeInPx),
    increaseFontSize: () => this._inlineCommands.setFontSize(this._currentFontSize + 1),
    decreaseFontSize: () => this._inlineCommands.setFontSize(Math.max(8, this._currentFontSize - 1)),
    getFontSize: () => this._currentFontSize,
    getFontFamily: (): string => {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0 && this.contentEl.contains(selection.anchorNode)) {
        let node: Node | null = selection.anchorNode;
        while (node && node !== this.contentEl) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node as HTMLElement;
            const family = el.style?.fontFamily;
            if (family) {
              const clean = family.split(',')[0].replace(/['"]/g, '').trim();
              if (clean) return clean;
            }
          }
          node = node.parentNode;
        }
      }
      return this._currentFontFamily;
    },

    // ── Text Color & Background ──
    setTextColor: (color: string) => this._inlineCommands.setStyle('color', color),
    setHighlight: (color: string) => this._inlineCommands.setStyle('backgroundColor', color),
    removeTextColor: () => this._inlineCommands.removeStyle('color'),
    removeHighlight: () => this._inlineCommands.removeStyle('backgroundColor'),

    // ── Block Formatting ──
    paragraph: () => this._blockCommands.setBlockType('P'),
    heading: (level: HeadingLevel) => this._blockCommands.setBlockType(`H${level}`),
    blockquote: () => this._blockCommands.toggleWrapBlock('BLOCKQUOTE'),
    codeBlock: () => this._blockCommands.setBlockType('PRE'),
    horizontalRule: () => this._blockCommands.insertHorizontalRule(),

    // ── Lists ──
    bulletList: (style?: BulletListStyle) => this._blockCommands.toggleList('UL', style),
    orderedList: (style?: NumberedListStyle) => this._blockCommands.toggleList('OL', undefined, style),
    taskList: () => this._blockCommands.toggleTaskList(),
    indent: () => this._blockCommands.indent(),
    outdent: () => this._blockCommands.outdent(),

    // ── Alignment, Spacing & Direction ──
    alignLeft: () => this._blockCommands.setAlignment('left'),
    alignCenter: () => this._blockCommands.setAlignment('center'),
    alignRight: () => this._blockCommands.setAlignment('right'),
    alignJustify: () => this._blockCommands.setAlignment('justify'),
    setTextAlign: (alignment: TextAlign) => this._blockCommands.setAlignment(alignment),
    setTextDirection: (direction: 'ltr' | 'rtl' | 'auto') => this._blockCommands.setTextDirection(direction),
    setLineHeight: (height: string | number) => this._blockCommands.setLineHeight(height),
    setParagraphSpacing: (position: 'before' | 'after', spacing?: string | number) =>
      this._blockCommands.setParagraphSpacing(position, spacing),
    getLineHeight: () => this._currentLineHeight,

    // ── Tables (First-Class Feature) ──
    insertTable: (options?: TableOptions) => this._tableCommands.insertTable(options),
    deleteTable: (table?: HTMLTableElement) => this._tableCommands.deleteTable(table),
    addRowAbove: (table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.addRowAbove(table, cell),
    addRowBelow: (table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.addRowBelow(table, cell),
    deleteRow: (table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.deleteRow(table, cell),
    addColumnLeft: (table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.addColumnLeft(table, cell),
    addColumnRight: (table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.addColumnRight(table, cell),
    deleteColumn: (table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.deleteColumn(table, cell),
    toggleHeaderRow: (table?: HTMLTableElement) => this._tableCommands.toggleHeaderRow(table),
    toggleHeaderColumn: (table?: HTMLTableElement) => this._tableCommands.toggleHeaderColumn(table),
    setCellBackground: (color: string, cell?: HTMLTableCellElement, cells?: HTMLTableCellElement[]) => this._tableCommands.setCellBackground(color, cell, cells),
    setTableBorderColor: (color: string, table?: HTMLTableElement) => this._tableCommands.setTableBorderColor(color, table),
    setTableBorder: (options: TableBorderOptions, table?: HTMLTableElement) => this._tableCommands.setTableBorder(options, table),
    toggleTableFullWidth: (table?: HTMLTableElement) => this._tableCommands.toggleTableFullWidth(table),
    setTableFullWidth: (fullWidth: boolean, table?: HTMLTableElement) => this._tableCommands.setTableFullWidth(fullWidth, table),
    setTableAlignment: (horizontal: TableHorizontalAlign, table?: HTMLTableElement) => this._tableCommands.setTableAlignment(horizontal, table),
    setCellAlignment: (horizontal?: TableHorizontalAlign, vertical?: TableVerticalAlign, cell?: HTMLTableCellElement, table?: HTMLTableElement, cells?: HTMLTableCellElement[]) => this._tableCommands.setCellAlignment(horizontal, vertical, cell, table, cells),
    setOddRowStriping: (color?: string | boolean, table?: HTMLTableElement) => this._tableCommands.setOddRowStriping(color, table),
    insertParagraphAboveTable: (table?: HTMLTableElement) => this._tableCommands.insertParagraphAbove(table),
    insertParagraphBelowTable: (table?: HTMLTableElement) => this._tableCommands.insertParagraphBelow(table),
    setColumnWidth: (colIndex: number, width: number | string, table?: HTMLTableElement) => this._tableCommands.setColumnWidth(colIndex, width, table),
    mergeCells: (table?: HTMLTableElement, cells?: HTMLTableCellElement[]) => this._tableCommands.mergeCells(table, cells),
    splitCell: (table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.splitCell(table, cell),
    duplicateRow: (table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.duplicateRow(table, cell),
    duplicateColumn: (table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.duplicateColumn(table, cell),
    setCellPadding: (value: string, table?: HTMLTableElement) => this._tableCommands.setCellPadding(value, table),
    clearCells: (table?: HTMLTableElement, cells?: HTMLTableCellElement[]) => this._tableCommands.clearCells(table, cells),
    pasteTableData: (data: string[][], table?: HTMLTableElement, cell?: HTMLTableCellElement) => this._tableCommands.pasteTableData(data, table, cell),

    // ── Text & Media ──
    insertText: (text: string) => this.transact(() => {
      this._ensureFocus();
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0 || !this.contentEl.contains(selection.anchorNode)) {
        this.focus('end');
      }
      this._insertText(text);
      this._commit();
    }),
    insertImage: (opts: { src: string; alt?: string; title?: string; width?: string; height?: string }) => this._insertCommands.insertImage(opts),
    setLink: (opts: { url: string; target?: string }) => this._insertCommands.setLink(opts),
    unsetLink: () => this._insertCommands.unsetLink(),
    insertMath: (opts: { latex: string; type: 'block' | 'inline' }) => this._insertCommands.insertMath(opts),
    insertPanel: (type: PanelType = 'info', initialContent?: string) => this._insertCommands.insertPanel(type, initialContent),
    insertCallout: (type: PanelType = 'info', initialContent?: string) => this._insertCommands.insertPanel(type, initialContent),
    insertDivider: (options?: DividerOptions) => this._insertCommands.insertCustomDivider(options),
    insertCustomDivider: (options?: DividerOptions) => this._insertCommands.insertCustomDivider(options),

    // ── History ──
    undo: () => this._undo(),
    redo: () => this._redo(),

    // ── Document & Selection ──
    selectAll: () => {
      this.focus('all');
      this.emit('selectionUpdate', { editor: this });
    },
    clearContent: () => this.clearContent(),
    clearAll: () => this.clearContent(),
    getActiveBlock: () => this._getActiveBlock(),
    clearFormatting: () => this._blockCommands.clearFormatting(),
  };

  // ═══════════════════════════════════════════
  // Public: State Queries
  // ═══════════════════════════════════════════

  /** Check if a format or block type is currently active */
  isActive(type: string, attrs?: Record<string, any>): boolean {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !this.contentEl.contains(sel.anchorNode)) return false;

    // Check inline marks
    if (MARK_TAG_MAP[type.toLowerCase()]) {
      const tag = MARK_TAG_MAP[type.toLowerCase()];
      return this._isWrappedIn(tag);
    }

    // Check blockquote
    const upperType = type.toUpperCase();
    if (upperType === 'BLOCKQUOTE') {
      return this._isInsideTag('BLOCKQUOTE');
    }

    // Check panel / callout
    if (upperType === 'PANEL' || upperType === 'CALLOUT') {
      return this.getActivePanel() !== null;
    }

    // Check headings
    const headingMatch = type.match(/^heading(\d)$/i) || type.match(/^h(\d)$/i);
    if (headingMatch) {
      const block = this._getActiveBlock();
      return block?.tagName === `H${headingMatch[1]}`;
    }

    // Check block type
    const block = this._getActiveBlock();
    if (block) {
      if (upperType === 'PARAGRAPH' || upperType === 'P') return block.tagName === 'P';
      if (upperType === 'PRE' || upperType === 'CODEBLOCK') return block.tagName === 'PRE';
      return block.tagName === upperType;
    }

    // Check alignment
    if (type.startsWith('align')) {
      const align = type.replace('align', '').toLowerCase() as TextAlign;
      const blocks = getSelectedBlocks(this.contentEl);
      return blocks.every(b => (b.style.textAlign || 'left') === align);
    }

    // Check list
    if (upperType === 'BULLETLIST' || upperType === 'UL') return this._isInsideTag('UL');
    if (upperType === 'ORDEREDLIST' || upperType === 'OL') return this._isInsideTag('OL');
    if (upperType === 'TABLE') return this._isInsideTag('TABLE');

    return false;
  }

  /** Check if cursor is currently inside a panel / callout */
  getActivePanel(): { panel: HTMLElement; body: HTMLElement; type: PanelType } | null {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;

    let node: Node | null = sel.anchorNode;
    while (node && node !== this.contentEl) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (el.classList.contains('editkit-panel')) {
          const body = (el.querySelector('.editkit-panel-body') as HTMLElement) || el;
          const type = (el.getAttribute('data-panel-type') as PanelType) || 'info';
          return { panel: el, body, type };
        }
      }
      node = node.parentNode;
    }
    return null;
  }

  /** Check if cursor is currently inside a table */
  getActiveTableCell(): TableCellInfo | null {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;

    let node: Node | null = sel.anchorNode;
    let cell: HTMLTableCellElement | null = null;
    let row: HTMLTableRowElement | null = null;
    let table: HTMLTableElement | null = null;

    while (node && node !== this.contentEl) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (!cell && (el.tagName === 'TD' || el.tagName === 'TH')) {
          cell = el as HTMLTableCellElement;
        }
        if (!row && el.tagName === 'TR') {
          row = el as HTMLTableRowElement;
        }
        if (!table && el.tagName === 'TABLE') {
          table = el as HTMLTableElement;
          break;
        }
      }
      node = node.parentNode;
    }

    if (!cell || !row || !table) return null;

    const rows = Array.from(table.rows);
    const rowIndex = rows.indexOf(row);
    const cells = Array.from(row.cells);
    const colIndex = cells.indexOf(cell);

    const info: TableCellInfo = {
      cell,
      row,
      table,
      rowIndex,
      colIndex,
      totalRows: rows.length,
      totalCols: row.cells.length,
      isHeader: cell.tagName === 'TH',
    };

    this._lastActiveTableCell = info;
    this._lastActiveTable = table;
    this._lastActiveCell = cell;

    return info;
  }

  /** Cells currently marked by the UI's multi-cell selection. */
  getSelectedTableCells(): HTMLTableCellElement[] {
    return Array.from(this.contentEl.querySelectorAll('td.editkit-cell-selected, th.editkit-cell-selected')) as HTMLTableCellElement[];
  }

  /** Check available commands. */
  can() {
    const hasSelection = (): boolean => {
      const selection = window.getSelection();
      return Boolean(selection && selection.rangeCount > 0 && this.contentEl.contains(selection.anchorNode));
    };
    const hasLink = (): boolean => {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) return false;
      let node: Node | null = selection.anchorNode;
      while (node && node !== this.contentEl) {
        if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'A') return true;
        node = node.parentNode;
      }
      return false;
    };

    return {
      undo: () => this._history.canUndo(),
      redo: () => this._history.canRedo(),
      tableAction: () => this.getActiveTableCell() !== null,
      bold: hasSelection,
      italic: hasSelection,
      underline: hasSelection,
      strikethrough: hasSelection,
      subscript: hasSelection,
      superscript: hasSelection,
      heading: hasSelection,
      paragraph: hasSelection,
      bulletList: hasSelection,
      orderedList: hasSelection,
      taskList: hasSelection,
      link: () => hasSelection() || hasLink(),
      unlink: hasLink,
    };
  }

  /** Save one history step and emit one update. Internal command boundary. */
  private _commit(): void {
    if (this._transactionDepth > 0) {
      this._transactionSteps++;
      return;
    }
    this._saveHistory();
    this._emitUpdate();
  }

  private _createCommandContext(): CommandContext {
    return {
      contentEl: this.contentEl,
      config: this._config,
      ensureFocus: () => this._ensureFocus(),
      focusElement: (element, position = 'end') => focusElementContents(element, position),
      restoreFocus: () => this._restoreFocusToContent(),
      commit: () => this._commit(),
      getActiveBlock: () => this._getActiveBlock(),
      getSelectedBlocks: () => getSelectedBlocks(this.contentEl),
      isInsideTag: (tagName) => this._isInsideTag(tagName),
      isWrappedIn: (tagName) => this._isWrappedIn(tagName),
      unwrapClosest: (tagName) => this._unwrapClosest(tagName),
      setHTML: (element, html) => this._setHTML(element, html),
      sanitizeHTML: (html) => this.sanitize(html),
      resolveTableInfo: (table, cell) => this._resolveTableInfo(table, cell),
      getCurrentFontFamily: () => this._currentFontFamily,
      setCurrentFontFamily: (family) => { this._currentFontFamily = family; },
      getCurrentFontSize: () => this._currentFontSize,
      setCurrentFontSize: (size) => { this._currentFontSize = size; },
      getCurrentLineHeight: () => this._currentLineHeight,
      setCurrentLineHeight: (height) => { this._currentLineHeight = height; },
    };
  }

  private _wrapCommandsInTransactions(): void {
    for (const name of TRANSACTIONAL_COMMANDS) {
      const command = (this.commands as Record<string, unknown>)[name];
      if (typeof command !== 'function') continue;
      (this.commands as Record<string, unknown>)[name] = (...args: unknown[]) =>
        this.transact(() => (command as (...a: unknown[]) => unknown)(...args));
    }
  }

  // ═══════════════════════════════════════════
  // Private: Event Listeners
  // ═══════════════════════════════════════════

  private _setupListeners(): void {
    // Keyboard shortcuts & Navigation
    this.contentEl.addEventListener('keydown', (e) => this._handleKeydown(e));

    // Input tracking for history
    this.contentEl.addEventListener('input', () => this._handleInput());

    // Composition (IME)
    this.contentEl.addEventListener('compositionstart', () => { this._isComposing = true; });
    this.contentEl.addEventListener('compositionend', () => {
      this._isComposing = false;
      this._handleInput();
    });

    // Focus / blur
    this.contentEl.addEventListener('focus', (e) => {
      this.root.classList.add('editkit--focused');
      this.emit('focus', { editor: this, event: e });
      this._config.onFocus?.(this);
    });
    this.contentEl.addEventListener('blur', (e) => {
      this.root.classList.remove('editkit--focused');
      this.emit('blur', { editor: this, event: e });
      this._config.onBlur?.(this);
    });

    // Paste handling
    this.contentEl.addEventListener('paste', (e) => this._handlePaste(e));

    // Drag & drop: content dragged in from other pages is sanitized like paste.
    this.contentEl.addEventListener('dragstart', () => { this._internalDrag = true; });
    this.contentEl.addEventListener('dragend', () => { this._internalDrag = false; });
    this.contentEl.addEventListener('drop', (e) => this._handleDrop(e));

    // Selection change
    this._selectionChangeHandler = () => {
      if (!this.isFocused) return;
      this.emit('selectionUpdate', { editor: this });
      this.emit('tableSelect', { cellInfo: this.getActiveTableCell() });
      this.extensionManager.emitSelectionChange();
      this._config.onSelectionUpdate?.(this);
    };
    document.addEventListener('selectionchange', this._selectionChangeHandler);
  }

  // ═══════════════════════════════════════════
  // Private: Keyboard Handling
  // ═══════════════════════════════════════════

  private _handleKeydown(e: KeyboardEvent): void {
    if (this._isComposing) return;
    if (this._handleMarkdownKeydown(e)) return;

    // Custom extension shortcuts
    const extShortcuts = this.extensionManager.getAllKeyboardShortcuts();
    for (const [combo, handler] of Object.entries(extShortcuts)) {
      // Check simple combo matching
      if (this._matchKeyCombo(combo, e)) {
        if (handler(this, e) !== false) {
          e.preventDefault();
          return;
        }
      }
    }

    const mod = e.metaKey || e.ctrlKey;

    // Built-in standard shortcuts
    if (mod && e.key === 'b') {
      e.preventDefault();
      this.commands.bold();
    } else if (mod && e.key === 'i') {
      e.preventDefault();
      this.commands.italic();
    } else if (mod && e.key === 'u') {
      e.preventDefault();
      this.commands.underline();
    } else if (mod && e.shiftKey && (e.key === 'S' || e.key === 's' || e.key === 'X' || e.key === 'x')) {
      e.preventDefault();
      this.commands.strikethrough();
    } else if (mod && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      this.emit('openLinkPopover', { editor: this });
    } else if (mod && e.key === 'z' && !e.shiftKey) {
      e.preventDefault();
      this.commands.undo();
    } else if (e.key === 'Backspace') {
      const panelInfo = this.getActivePanel();
      if (panelInfo) {
        const { panel, body } = panelInfo;
        const text = body.textContent || '';
        if (text.trim() === '' || body.innerHTML === '<p><br></p>' || body.innerHTML === '<br>' || body.innerHTML === '') {
          e.preventDefault();
          const prev = panel.previousElementSibling as HTMLElement;
          const next = panel.nextElementSibling as HTMLElement;
          panel.remove();
          
          const target = prev || next || this.contentEl;
          const range = document.createRange();
          range.selectNodeContents(target);
          range.collapse(false);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
          
          this._saveHistory();
          this._emitUpdate();
          return;
        }
      }
    } else if (mod && ((e.key === 'z' && e.shiftKey) || e.key === 'y')) {
      e.preventDefault();
      this.commands.redo();
    } else if (e.key === 'Tab') {
      this._handleTabKey(e);
    } else if (e.key === 'Enter' && !e.shiftKey) {
      this._handleEnterKey(e);
    }
  }

  private _matchKeyCombo(combo: string, e: KeyboardEvent): boolean {
    const parts = combo.toLowerCase().split(/[-+]/);
    const modRequired = parts.includes('ctrl') || parts.includes('mod') || parts.includes('meta');
    const shiftRequired = parts.includes('shift');
    const altRequired = parts.includes('alt');
    const key = parts[parts.length - 1];

    const hasMod = e.metaKey || e.ctrlKey;
    if (modRequired !== hasMod) return false;
    if (shiftRequired !== e.shiftKey) return false;
    if (altRequired !== e.altKey) return false;

    return e.key.toLowerCase() === key;
  }

  private _handleTabKey(e: KeyboardEvent): void {
    const cellInfo = this.getActiveTableCell();
    if (cellInfo) {
      e.preventDefault();
      if (e.shiftKey) {
        // Shift+Tab: move to previous cell
        this._tableCommands.navigateCell(cellInfo, 'prev');
      } else {
        // Tab: move to next cell (or add row if at end)
        this._tableCommands.navigateCell(cellInfo, 'next');
      }
      return;
    }

    if (this._isInsideTag('LI')) {
      e.preventDefault();
      if (e.shiftKey) {
        this.commands.outdent();
      } else {
        this.commands.indent();
      }
    }
  }

  private _handleEnterKey(e: KeyboardEvent): void {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const block = this._getActiveBlock();
    if (!block) return;

    // Inside a table cell — keep enter inside cell
    if (block.tagName === 'TD' || block.tagName === 'TH' || this._isInsideTag('TABLE')) {
      return; // Standard behavior or default line break
    }

    // Inside panel / callout
    const panelInfo = this.getActivePanel();
    if (panelInfo) {
      const { panel, body } = panelInfo;
      const paragraphs = Array.from(body.querySelectorAll('p'));
      const activeBlock = this._getActiveBlock();
      if (paragraphs.length > 1 && activeBlock === paragraphs[paragraphs.length - 1] && (activeBlock.textContent || '').trim() === '') {
        e.preventDefault();
        activeBlock.remove();
        let next = panel.nextElementSibling as HTMLElement;
        if (!next || next.tagName !== 'P') {
          next = document.createElement('p');
          this._setHTML(next, '<br>');
          panel.parentNode!.insertBefore(next, panel.nextSibling);
        }
        const range = document.createRange();
        range.selectNodeContents(next);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        this._saveHistory();
        this._emitUpdate();
        return;
      }
    }

    // Inside heading — create clean paragraph below
    if (/^H[1-6]$/.test(block.tagName)) {
      e.preventDefault();
      const range = sel.getRangeAt(0);

      const afterRange = document.createRange();
      afterRange.setStart(range.endContainer, range.endOffset);
      afterRange.setEndAfter(block.lastChild || block);
      const afterContent = afterRange.extractContents();

      const p = document.createElement('p');
      if (afterContent.textContent?.trim()) {
        p.appendChild(afterContent);
      } else {
        this._setHTML(p, '<br>');
      }

      block.parentNode!.insertBefore(p, block.nextSibling);

      const newRange = document.createRange();
      newRange.setStart(p, 0);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);

      this._saveHistory();
      this._emitUpdate();
    }
  }

  private _handleInput(): void {
    if (this._isComposing) return;
    if (this._handleMarkdownInput()) return;

    if (this._historyDebounce) clearTimeout(this._historyDebounce);
    this._historyDebounce = setTimeout(() => {
      this._saveHistory();
    }, 300);

    this._emitUpdate();
  }

  private _handleMarkdownKeydown(e: KeyboardEvent): boolean {
    if (e.key !== ' ' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false;
    if (!this._config.editable) return false;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return false;
    if (selection.anchorNode?.nodeType !== Node.TEXT_NODE) return false;

    const block = this._getActiveBlock();
    if (!block || block.tagName === 'PRE') return false;

    let typed = '';
    try {
      const range = document.createRange();
      range.selectNodeContents(block);
      range.setEnd(selection.anchorNode, selection.anchorOffset);
      typed = range.toString();
    } catch {
      return false;
    }

    const shortcut = matchBlockShortcut(typed);
    if (!shortcut) return false;
    e.preventDefault();

    this.transact(() => {
      const range = document.createRange();
      range.selectNodeContents(block);
      range.setEnd(selection.anchorNode!, selection.anchorOffset);
      range.deleteContents();
      focusElementContents(block, 'start');

      switch (shortcut.kind) {
        case 'heading': this.commands.heading(shortcut.level); break;
        case 'bulletList': this.commands.bulletList(); break;
        case 'orderedList': this.commands.orderedList(); break;
        case 'taskList': this.commands.taskList(); break;
        case 'blockquote': this.commands.blockquote(); break;
        case 'codeBlock': this.commands.codeBlock(); break;
        case 'horizontalRule': this.commands.horizontalRule(); break;
      }
      this._commit();
    });
    return true;
  }

  private _handleMarkdownInput(): boolean {
    if (!this._config.editable) return false;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return false;
    const node = selection.anchorNode;
    if (node?.nodeType !== Node.TEXT_NODE) return false;

    const shortcut = matchInlineShortcut((node as Text).data.slice(0, selection.anchorOffset));
    if (!shortcut) return false;

    if (this._historyDebounce) {
      clearTimeout(this._historyDebounce);
      this._historyDebounce = null;
    }
    this._saveHistory();

    const start = selection.anchorOffset - shortcut.full.length;
    this.transact(() => {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, selection.anchorOffset);
      range.deleteContents();

      const wrapper = document.createElement(shortcut.tag);
      wrapper.textContent = shortcut.text;
      range.insertNode(wrapper);

      const after = document.createRange();
      after.setStartAfter(wrapper);
      after.collapse(true);
      selection.removeAllRanges();
      selection.addRange(after);
      this._commit();
    });
    return true;
  }

  private _handlePaste(e: ClipboardEvent): void {
    e.preventDefault();
    if (!e.clipboardData) return;
    this._flushPendingHistory();
    this._insertTransferData(e.clipboardData);
  }

  private _handleDrop(e: DragEvent): void {
    // Drop zones inside blocks (images, columns) handle their own drops.
    if (e.defaultPrevented || !this.isEditable) return;
    if (this._internalDrag) {
      // Moving already-sanitized editor content: let the browser move it, then record it.
      this._internalDrag = false;
      setTimeout(() => {
        this._saveHistory();
        this._emitUpdate();
      }, 0);
      return;
    }
    const data = e.dataTransfer;
    if (!data) return;
    e.preventDefault();
    this._flushPendingHistory();
    this._placeCaretAtPoint(e.clientX, e.clientY);
    this._insertTransferData(data);
  }

  private _placeCaretAtPoint(x: number, y: number): void {
    const doc = this.contentEl.ownerDocument as Document & {
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    };
    let range: Range | null = null;
    if (typeof doc.caretPositionFromPoint === 'function') {
      const pos = doc.caretPositionFromPoint(x, y);
      if (pos) {
        range = doc.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
      }
    } else if (typeof doc.caretRangeFromPoint === 'function') {
      range = doc.caretRangeFromPoint(x, y);
    }
    const sel = window.getSelection();
    if (range && sel && this.contentEl.contains(range.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(range);
    } else if (sel && (sel.rangeCount === 0 || !this.contentEl.contains(sel.anchorNode))) {
      this._ensureFocus();
      this._moveCursorToEnd();
    }
  }

  /** Commit pending debounced typing so the next change is its own undo step. */
  private _flushPendingHistory(): void {
    if (this._historyDebounce) {
      clearTimeout(this._historyDebounce);
      this._historyDebounce = null;
      this._saveHistory();
    }
  }

  /** Insert clipboard or drag-and-drop data at the current selection. */
  private _insertTransferData(data: DataTransfer): void {
    const html = data.getData('text/html');
    const text = (data.getData('text/plain') || '').trim();

    if (this._config.pasteMode === 'plain-text') {
      const paragraphs = text.split(/\n\n|\n/).filter(Boolean);
      if (paragraphs.length <= 1) {
        this._insertText(text);
      } else {
        const phtml = paragraphs.map(p => `<p>${escapeHTML(p)}</p>`).join('');
        this._insertHTML(phtml);
      }
      this._saveHistory();
      this._emitUpdate();
      return;
    }

    // 1. Check for image files or screenshot blobs
    const imageItem = data.items
      ? Array.from(data.items).find(item => item.type.startsWith('image/'))
      : null;
    const imageFile = imageItem?.getAsFile()
      || (data.files?.length ? Array.from(data.files).find(file => file.type.startsWith('image/')) : null);

    if (imageFile) {
      const mixedHTML = html
        ? html.replace(/<img\b[^>]*>/gi, '').trim()
        : '';
      const hasMixedContent = Boolean(mixedHTML && /\S/.test(mixedHTML.replace(/<[^>]*>/g, '')))
        || (!html && Boolean(text));
      this._insertUploadedImage(imageFile, imageFile.name || 'Pasted image', hasMixedContent ? () => {
        if (mixedHTML) {
          this._insertHTML(this._sanitizeHTML(mixedHTML));
        } else if (text) {
          this._insertText(text);
        }
        this._saveHistory();
        this._emitUpdate();
      } : undefined);
      return;
    }

    if (data.items) {
      for (const item of Array.from(data.items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            this._insertUploadedImage(file, 'Pasted image');
            return;
          }
        }
      }
    }

    if ((!data.items || data.items.length === 0) && data.files?.length) {
      const file = Array.from(data.files).find(f => f.type.startsWith('image/'));
      if (file) {
        this._insertUploadedImage(file, file.name || 'Dropped image');
        return;
      }
    }

    // 2. Check if pasted text is an image URL
    const isImageUrl = /^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg|avif)(\?.*)?$/i.test(text)
      || /^data:image\/[a-zA-Z+]+;base64,/.test(text)
      || (/^https?:\/\/(images\.unsplash\.com|cdn\.|i\.imgur\.com|media\.)/i.test(text));

    if (isImageUrl) {
      this.commands.insertImage({ src: text, alt: 'Inserted image' });
      return;
    }

    const activeTable = this.getActiveTableCell();
    if (activeTable) {
      const spreadsheet = html && /<table[\s>]/i.test(html)
        ? this._parseSpreadsheetHTML(html)
        : null;
      const plain = data.getData('text/plain') || '';
      const rows = spreadsheet || (plain.includes('\t') ? plain.replace(/\r/g, '').split('\n').filter(row => row.length).map(row => row.split('\t')) : null);
      if (rows && rows.length) {
        this.commands.pasteTableData(rows, activeTable.table, activeTable.cell);
        return;
      }
    } else if (text.includes('\t') && !html) {
      // Plain TSV is spreadsheet data. A native HTML table should continue
      // through the rich paste path below so nested lists, spans and inline
      // formatting are not flattened into cell text.
      const rows = text.replace(/\r/g, '').split('\n').filter(row => row.length).map(row => row.split('\t'));
      if (rows && rows.length) {
        this.transact(() => {
          const cols = Math.max(...rows.map(row => row.length));
          this.commands.insertTable({ rows: Math.max(1, rows.length), cols, withHeaderRow: false });
          const info = this.getActiveTableCell();
          this.commands.pasteTableData(rows, info?.table, info?.cell);
        });
        return;
      }
    }

    if (html) {
      const sanitized = this._sanitizeHTML(html);
      this._insertHTML(sanitized);
    } else {
      const paragraphs = text.split(/\n\n|\n/).filter(Boolean);
      if (paragraphs.length <= 1) {
        this._insertText(text);
      } else {
        const phtml = paragraphs.map(p => `<p>${escapeHTML(p)}</p>`).join('');
        this._insertHTML(phtml);
      }
    }

    this._saveHistory();
    this._emitUpdate();
  }

  // ═══════════════════════════════════════════
  // Private: Typography & Formatting
  // ═══════════════════════════════════════════

  private _resolveTableInfo(targetTable?: HTMLTableElement, targetCell?: HTMLTableCellElement): TableCellInfo | null {
    if (targetTable && targetTable.isConnected) {
      const rows = Array.from(targetTable.rows);
      const row = (targetCell ? (targetCell.closest('tr') as HTMLTableRowElement | null) : null) || rows[0] || null;
      const cell = targetCell || (row ? (row.cells[0] as HTMLTableCellElement | null) : null) || (targetTable.querySelector('td, th') as HTMLTableCellElement | null);
      if (!cell || !row) return null;
      const rowIndex = rows.indexOf(row);
      const colIndex = Array.from(row.cells).indexOf(cell);
      return {
        table: targetTable,
        cell,
        row,
        rowIndex: Math.max(0, rowIndex),
        colIndex: Math.max(0, colIndex),
        totalRows: rows.length,
        totalCols: row.cells.length,
        isHeader: cell.tagName === 'TH',
      };
    }

    const current = this.getActiveTableCell();
    if (current && current.table && current.table.isConnected) {
      return current;
    }

    if (this._lastActiveTableCell && this._lastActiveTableCell.table && this._lastActiveTableCell.table.isConnected) {
      return this._lastActiveTableCell;
    }

    if (this._lastActiveTable && this._lastActiveTable.isConnected) {
      const rows = Array.from(this._lastActiveTable.rows);
      const row = rows[0] || null;
      const cell = (this._lastActiveCell && this._lastActiveCell.isConnected) ? this._lastActiveCell : (this._lastActiveTable.querySelector('td, th') as HTMLTableCellElement | null);
      if (!cell || !row) return null;
      return {
        table: this._lastActiveTable,
        cell,
        row,
        rowIndex: 0,
        colIndex: 0,
        totalRows: rows.length,
        totalCols: row.cells.length,
        isHeader: cell.tagName === 'TH',
      };
    }

    return null;
  }

  private _saveHistory(): void {
    this._history.push({
      html: this.getHTML(),
      selection: captureSelection(this.contentEl),
      timestamp: Date.now(),
    });
    this._emitHistoryChange();
  }

  private _emitHistoryChange(): void {
    this.emit('historyChange', {
      editor: this,
      canUndo: this._history.canUndo(),
      canRedo: this._history.canRedo(),
    });
  }

  private _undo(): void {
    const entry = this._history.undo();
    if (!entry) return;
    this._setContentHTML(entry.html);
    this._restoreSelection(entry.selection);
    this._emitUpdate();
    this._emitHistoryChange();
  }

  private _redo(): void {
    const entry = this._history.redo();
    if (!entry) return;
    this._setContentHTML(entry.html);
    this._restoreSelection(entry.selection);
    this._emitUpdate();
    this._emitHistoryChange();
  }

  private _restoreSelection(saved: SavedSelection | null): void {
    restoreSelection(this.contentEl, saved);
  }

  // ═══════════════════════════════════════════
  // Private: DOM & Node Helpers
  // ═══════════════════════════════════════════

  private _ensureFocus(): void {
    if (!this.isFocused) this.contentEl.focus();
  }

  private _getActiveBlock(): HTMLElement | null {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    return findClosestBlock(sel.anchorNode!, this.contentEl);
  }

  private _isWrappedIn(tagName: string): boolean {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;

    let node: Node | null = sel.anchorNode;
    while (node && node !== this.contentEl) {
      if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === tagName) {
        return true;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (tagName === 'STRONG' || tagName === 'B') {
          const fw = window.getComputedStyle(el).fontWeight;
          if (fw === 'bold' || parseInt(fw) >= 700) {
            if (el !== this.contentEl) return true;
          }
        }
        if (tagName === 'EM' || tagName === 'I') {
          if (window.getComputedStyle(el).fontStyle === 'italic') {
            if (el !== this.contentEl) return true;
          }
        }
      }
      node = node.parentNode;
    }
    return false;
  }

  private _isInsideTag(tagName: string): boolean {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    return !!this._findAncestor(sel.anchorNode, tagName);
  }

  private _findAncestor(node: Node | null, tagName: string): Element | null {
    let current: Node | null = node;
    while (current && current !== this.contentEl) {
      if (current.nodeType === Node.ELEMENT_NODE && (current as Element).tagName === tagName) {
        return current as Element;
      }
      current = current.parentNode;
    }
    return null;
  }

  private _unwrapClosest(tagName: string): void {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    let node: Node | null = sel.anchorNode;
    while (node && node !== this.contentEl) {
      if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === tagName) {
        const parent = node.parentNode!;
        while (node.firstChild) {
          parent.insertBefore(node.firstChild, node);
        }
        parent.removeChild(node);
        return;
      }
      node = node.parentNode;
    }
  }

  private _moveCursorToEnd(): void {
    const range = document.createRange();
    range.selectNodeContents(this.contentEl);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  private _moveCursorToStart(): void {
    const range = document.createRange();
    range.selectNodeContents(this.contentEl);
    range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  private _selectAll(): void {
    const range = document.createRange();
    range.selectNodeContents(this.contentEl);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  private _restoreFocusToContent(): void {
    requestAnimationFrame(() => {
      if (!this.isFocused) this.contentEl.focus();
    });
  }

  private _insertText(text: string): void {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  private _insertHTML(html: string): void {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    range.deleteContents();

    const temp = document.createElement('div');
    this._setHTML(temp, html);

    const frag = document.createDocumentFragment();
    let lastNode: Node | null = null;
    while (temp.firstChild) {
      lastNode = frag.appendChild(temp.firstChild);
    }
    range.insertNode(frag);

    if (lastNode) {
      const newRange = document.createRange();
      newRange.setStartAfter(lastNode);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
    }
  }

  /**
   * Assign HTML to an element. With sanitization on (the default) the string
   * goes through the sanitizer, which returns TrustedHTML when the page
   * enforces Trusted Types, so editing works under `require-trusted-types-for`.
   */
  private _setHTML(el: Element, html: string): void {
    el.innerHTML = this._sanitizer ? this._sanitizer.toTrusted(html) : html;
  }

  /** Replace the content element's HTML through the sanitizer (Trusted Types aware). */
  private _setContentHTML(html: string): void {
    this.contentEl.innerHTML = this._sanitizer ? this._sanitizer.toTrusted(html) : html;
  }

  /**
   * Clean pasted/dropped HTML: security sanitization first, then EditKit's
   * normalization (theme colors, table dimensions, legacy attributes).
   */
  private _insertUploadedImage(file: File, fallbackAlt: string, onComplete?: () => void): void {
    const adapter = this._config.upload;
    if (typeof adapter === 'function') {
      const controller = new AbortController();
      Promise.resolve(adapter(file, { signal: controller.signal, onProgress: () => {} }))
        .then(result => {
          if (this._isDestroyed) return;
          this.commands.insertImage({ src: result.url, alt: result.name || fallbackAlt, title: result.name });
          onComplete?.();
        })
        .catch(error => {
          this.emit('contentError', { editor: this, message: 'Image upload failed', error });
        });
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (dataUrl && !this._isDestroyed) {
        this.commands.insertImage({ src: dataUrl, alt: fallbackAlt });
        onComplete?.();
      }
    };
    reader.readAsDataURL(file);
  }

  private _parseSpreadsheetHTML(html: string): string[][] | null {
    const template = document.createElement('template');
    template.innerHTML = this.sanitize(html);
    const table = template.content.querySelector('table');
    if (!table) return null;
    const rows: string[][] = [];
    for (const row of Array.from(table.querySelectorAll('tr'))) {
      const values: string[] = [];
      for (const cell of Array.from(row.querySelectorAll('td,th'))) {
        values.push((cell.textContent || '').trim());
      }
      if (values.length) rows.push(values);
    }
    return rows.length ? rows : null;
  }

  private _sanitizeHTML(html: string): string {
    const safe = this._sanitizer ? this._sanitizer(html) : html;
    // <template> parsing is inert: no scripts run and no resources load.
    const template = document.createElement('template');
    this._setHTML(template, safe);
    const temp = document.createElement('div');
    temp.appendChild(template.content ?? template);

    // Word and Google Docs add wrapper ids, Mso classes and proprietary
    // mso-* declarations around otherwise useful semantic markup. Normalize
    // those artifacts before the regular paste allowlist runs.
    temp.querySelectorAll('[id^="docs-internal-guid"], [data-docs-internal-guid]').forEach(wrapper => {
      const parent = wrapper.parentNode;
      if (!parent) return;
      while (wrapper.firstChild) parent.insertBefore(wrapper.firstChild, wrapper);
      wrapper.remove();
    });
    temp.querySelectorAll<HTMLElement>('[class], [style]').forEach(element => {
      if (element.classList.length) {
        for (const className of Array.from(element.classList)) {
          if (/^mso/i.test(className)) element.classList.remove(className);
        }
        if (!element.className) element.removeAttribute('class');
      }
      const style = element.getAttribute('style');
      if (style && /mso-/i.test(style)) {
        const cleaned = style.split(';').filter(part => !/mso-/i.test(part)).join(';').trim();
        if (cleaned) element.setAttribute('style', cleaned);
        else element.removeAttribute('style');
      }
    });

    temp.querySelectorAll(
      'script, style, link, meta, base, iframe, object, embed, form, input, button, textarea, select, option, template, svg, foreignObject'
    ).forEach(el => el.remove());

    const allElements = temp.querySelectorAll('*');
    allElements.forEach(el => {
      const isTableLayoutElement = TABLE_LAYOUT_TAGS.has(el.tagName);
      const attrs = Array.from(el.attributes);
      attrs.forEach(attr => {
        const attrName = attr.name.toLowerCase();

        if (attrName === 'style') {
          const style = (el as HTMLElement).style;
          // Let the editor theme own foreground and background colors. Copied
          // pages commonly include white backgrounds and dark text inline,
          // which otherwise override the editor's dark theme.
          const safeProps = ['text-align', 'font-weight', 'font-style',
            'text-decoration', 'font-size', 'font-family'];
          const safeStyles: string[] = [];
          for (const prop of safeProps) {
            const val = style.getPropertyValue(prop);
            if (val) safeStyles.push(`${prop}: ${val}`);
          }
          if (safeStyles.length > 0) {
            el.setAttribute('style', safeStyles.join('; '));
          } else {
            el.removeAttribute(attr.name);
          }
        } else if (
          attrName.startsWith('on') ||
          attrName === 'srcdoc' ||
          attrName === 'srcset' ||
          attrName === 'bgcolor' ||
          attrName === 'color' ||
          attrName === 'background' ||
          (isTableLayoutElement && (attrName === 'width' || attrName === 'height'))
        ) {
          // Remove event handlers and legacy presentational attributes that can
          // bypass the inline-style filter above. Table dimensions are also
          // normalized so copied column widths cannot force a cramped layout.
          el.removeAttribute(attr.name);
        }
      });

      const urlAttributes = ['href', 'src', 'xlink:href', 'action', 'formaction', 'poster'];
      for (const attrName of urlAttributes) {
        const value = el.getAttribute(attrName);
        if (value !== null && this._isUnsafePastedURL(value, el, attrName)) {
          el.removeAttribute(attrName);
        }
      }

      if (el.tagName === 'A' && el.getAttribute('target')?.toLowerCase() === '_blank') {
        const rel = new Set((el.getAttribute('rel') || '').split(/\s+/).filter(Boolean));
        rel.add('noopener');
        rel.add('noreferrer');
        el.setAttribute('rel', Array.from(rel).join(' '));
      }
    });

    return temp.innerHTML;
  }

  private _isUnsafePastedURL(value: string, el: Element, attrName: string): boolean {
    // Browsers ignore ASCII control characters/whitespace while parsing a URL
    // scheme, so normalize them before validating mixed-case payloads.
    const normalized = value
      .replace(/[\u0000-\u0020\u007f-\u009f]/g, '')
      .toLowerCase();

    if (/^(?:javascript|vbscript):/.test(normalized)) return true;
    if (normalized.startsWith('data:')) {
      return !(
        el.tagName === 'IMG' &&
        attrName === 'src' &&
        /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i.test(normalized)
      );
    }
    return false;
  }

  // ═══════════════════════════════════════════
  // Private: Emit
  // ═══════════════════════════════════════════

  private _emitUpdate(): void {
    const wasEmpty = this.contentEl.classList.contains('editkit-content--empty');
    if (this.isEmpty) {
      if (!wasEmpty) {
        void this.contentEl.offsetWidth;
        this.contentEl.classList.add('editkit-content--empty');
      }
    } else {
      if (wasEmpty) {
        this.contentEl.classList.remove('editkit-content--empty');
      }
    }

    this.emit('update', { editor: this });
    this.extensionManager.emitUpdate();
    this._config.onUpdate?.(this);
  }
}

// ═══════════════════════════════════════════
// Factory Function
// ═══════════════════════════════════════════

export function createEditor(config: EditKitConfig = {}): EditKitEditor {
  return new EditKitEditor(config);
}
