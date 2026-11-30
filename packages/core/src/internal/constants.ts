// ============================================================
// EditKit — Shared DOM constants
// ============================================================

/** Block-level tags recognized by the editor. */
export const BLOCK_TAGS = new Set([
  'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'BLOCKQUOTE', 'PRE', 'UL', 'OL', 'LI', 'HR',
  'DIV', 'TABLE', 'TR', 'TD', 'TH', 'THEAD', 'TBODY',
  'DETAILS', 'SUMMARY', 'FIGURE', 'FIGCAPTION', 'NAV',
]);

/** Table elements whose copied dimensions should not control pasted layout. */
export const TABLE_LAYOUT_TAGS = new Set([
  'TABLE', 'COLGROUP', 'COL', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH',
]);

/**
 * UI packages may temporarily mount editing controls inside the content tree.
 * Keep those controls out of previews, saved HTML, JSON, and undo snapshots.
 */
export const TRANSIENT_CONTENT_SELECTOR = [
  '[data-editkit-transient]',
  // Legacy selectors clean content produced before the transient marker existed.
  '.editkit-table-col-resizer',
  '.editkit-table-row-resizer',
].join(',');

export const RUNTIME_ATTRIBUTES_SELECTOR = '[data-editkit-runtime-attrs]';

/** Inline mark type → HTML tag. */
export const MARK_TAG_MAP: Record<string, string> = {
  bold: 'STRONG',
  italic: 'EM',
  underline: 'U',
  strikethrough: 'S',
  code: 'CODE',
  keyboard: 'KBD',
  kbd: 'KBD',
  subscript: 'SUB',
  superscript: 'SUP',
};

/** HTML tag → inline mark type. */
export const TAG_MARK_MAP: Record<string, string> = {
  STRONG: 'bold',
  B: 'bold',
  EM: 'italic',
  I: 'italic',
  U: 'underline',
  S: 'strikethrough',
  STRIKE: 'strikethrough',
  DEL: 'strikethrough',
  CODE: 'code',
  KBD: 'keyboard',
  SUB: 'subscript',
  SUP: 'superscript',
};

export const HIGHLIGHT_SELECTOR = '[data-editkit-highlight]';
