// ============================================================
// EditKit — Comprehensive Core Type Definitions
// ============================================================

import type { Extension, CustomToolbarItem } from './Extension';
import type { SanitizeOption } from './sanitize';
import type { TranslationDictionary } from './i18n';

/** Callout / Alert Panel Types */
export type PanelType = 'info' | 'warning' | 'error' | 'success' | 'note';

/** Clipboard insertion policy for rich paste events. */
export type PasteMode = 'keep-formatting' | 'plain-text';

/** Custom Divider / Horizontal Rule Options */
export interface DividerOptions {
  color?: string;
  style?: 'solid' | 'dashed' | 'dotted' | 'double' | string;
  width?: string;
  thickness?: number;
}

/** Table Insertion and Styling Options */
export type TableBorderSize = 'none' | 'thin' | 'medium' | 'thick';

export interface TableBorderOptions {
  size?: TableBorderSize;
  color?: string;
}

export type TableHorizontalAlign = 'left' | 'center' | 'right';
export type TableVerticalAlign = 'top' | 'middle' | 'bottom';

export interface TableOptions {
  rows?: number;
  cols?: number;
  withHeaderRow?: boolean;
  withHeaderCol?: boolean;
  striped?: boolean;
  borderColor?: string;
  headerBackground?: string;
  fullWidth?: boolean;
}

export interface TableCellInfo {
  cell: HTMLTableCellElement;
  row: HTMLTableRowElement;
  table: HTMLTableElement;
  rowIndex: number;
  colIndex: number;
  totalRows: number;
  totalCols: number;
  isHeader: boolean;
}

/** Configuration for creating an editor instance */
export interface EditKitConfig {
  /** Container element or selector to mount the editor into */
  element?: HTMLElement | string;
  /**
   * Initial HTML content. Sanitized with the `sanitize` policy before it is
   * inserted into the DOM.
   */
  content?: string;
  /**
   * HTML sanitization policy for content, setContent, paste, drop and history.
   * Default `true` (EditKit policy built on DOMPurify). Pass an object to
   * adjust allowlists, a function to use your own sanitizer, or `false` to
   * insert trusted HTML unchanged.
   */
  sanitize?: SanitizeOption;
  /** Paste policy. Defaults to `keep-formatting`. */
  pasteMode?: PasteMode;
  /** Whether the editor is editable (default: true) */
  editable?: boolean;
  /** Theme: 'light' | 'dark' | 'system' */
  theme?: 'light' | 'dark' | 'system';
  /** UI locale. Defaults to `en`; regional tags such as `bn-BD` are supported. */
  locale?: string;
  /** Per-instance translation overrides keyed by translation id. */
  translations?: TranslationDictionary;
  /** Default text direction for the editable area. */
  direction?: 'ltr' | 'rtl' | 'auto';
  /** Placeholder text when editor is empty */
  placeholder?: string;
  /** Auto-focus on mount */
  autofocus?: boolean;
  /** Default Font Family (e.g. 'DM Sans', 'Inter') */
  defaultFontFamily?: string;
  /** Default Font Size in px (e.g. 14, 16) */
  defaultFontSize?: number;
  /** Maximum history stack size (default: 100) */
  historyDepth?: number;
  /** Custom extensions / plugins */
  extensions?: Extension[];
  /** Optional async upload adapter for images and file attachments. */
  upload?: UploadAdapter;
  /** Optional async metadata adapter used by link preview blocks. */
  linkPreview?: LinkPreviewAdapter;
  /** Custom toolbar items registered by caller */
  customToolbarItems?: CustomToolbarItem[];
  /** Callback on content change */
  onUpdate?: (editor: any) => void;
  /** Callback on editor creation */
  onCreate?: (editor: any) => void;
  /** Callback on selection change */
  onSelectionUpdate?: (editor: any) => void;
  /** Callback on focus */
  onFocus?: (editor: any) => void;
  /** Callback on blur */
  onBlur?: (editor: any) => void;
}

export interface EditorStats {
  words: number;
  characters: number;
  charactersWithoutSpaces: number;
  paragraphs: number;
  readingTimeMinutes: number;
}

export interface UploadContext {
  signal: AbortSignal;
  onProgress(percent: number): void;
}

export interface UploadResult {
  url: string;
  name?: string;
  size?: number;
  mimeType?: string;
}

export interface UploadAdapter {
  (file: File, context: UploadContext): Promise<UploadResult>;
  accept?: string[];
  maxSize?: number;
}

export interface LinkPreviewResult {
  title: string;
  description?: string;
  image?: string;
  siteName?: string;
}

export type LinkPreviewAdapter = (url: string) => Promise<LinkPreviewResult>;

/** JSON representation of an editor document */
export interface EditorJSON {
  type: 'doc';
  content: NodeJSON[];
  version: number;
}

/** JSON representation of a node */
export interface NodeJSON {
  type: string;
  attrs?: Record<string, any>;
  content?: NodeJSON[];
  marks?: MarkJSON[];
  text?: string;
}

/** JSON representation of a mark (inline formatting) */
export interface MarkJSON {
  type: string;
  attrs?: Record<string, any>;
}

/** Saved selection state for history */
export interface SavedSelection {
  anchorPath: number[];
  anchorOffset: number;
  focusPath: number[];
  focusOffset: number;
  /** Logical text offsets used when DOM paths change during a content update. */
  anchorTextOffset?: number;
  focusTextOffset?: number;
}

/** History entry — snapshot of editor state */
export interface HistoryEntry {
  html: string;
  selection: SavedSelection | null;
  timestamp: number;
}

/** Text alignment options */
export type TextAlign = 'left' | 'center' | 'right' | 'justify';

/** Heading levels (1-6) */
export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/** Bullet style variants */
export type BulletListStyle = 'default' | 'circle' | 'square';

/** Numbered list style variants */
export type NumberedListStyle = 'decimal' | 'lower-alpha' | 'lower-roman';

/** Payload for a committed programmatic transaction. */
export interface TransactionEventPayload {
  editor: any;
  /** Number of command steps executed inside the transaction. */
  steps: number;
}

/** Payload after the undo/redo stack changed. */
export interface HistoryChangeEventPayload {
  editor: any;
  canUndo: boolean;
  canRedo: boolean;
}

/** Payload for recoverable content errors (invalid JSON, failed insertion). */
export interface ContentErrorEventPayload {
  editor: any;
  message: string;
  error?: unknown;
}

/** Editor event types */
export interface EditKitEvents {
  create: { editor: any };
  contentSet: { editor: any };
  update: { editor: any };
  transaction: TransactionEventPayload;
  historyChange: HistoryChangeEventPayload;
  contentError: ContentErrorEventPayload;
  selectionUpdate: { editor: any };
  focus: { editor: any; event: FocusEvent };
  blur: { editor: any; event: FocusEvent };
  destroy: { editor: any };
  tableSelect: { cellInfo: TableCellInfo | null };
  openLinkPopover: { editor: any };
  localeChange: { editor: any; locale: string };
}
