/**
 * Builds a document holding every kind of content EditKit can save — text,
 * lists, tables, panels, math, code and each toolbar/slash content block —
 * through the editor's own commands, then returns `editor.getHTML()`. Editor
 * chrome is marked transient and left out by serialization, so the result is
 * exactly what a site stores and later displays.
 *
 * Needs a DOM: import after installing JSDOM globals (see content-css.test.mjs).
 */
const { EditKitEditor } = await import('../packages/core/dist/index.js');
const { createToolbar, createChartBlock, createHtmlBlock, createTocBlock, createDetailsBlock } = await import(
  '../packages/ui/dist/index.js'
);

/** Moves the caret into a new, empty paragraph at the end of the document. */
function caretAtEnd(editor) {
  const paragraph = document.createElement('p');
  paragraph.appendChild(document.createElement('br'));
  editor.contentEl.appendChild(paragraph);
  const range = document.createRange();
  range.setStart(paragraph, 0);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  editor.contentEl.focus();
}

export function buildContentCorpus() {
  const editor = new EditKitEditor({
    content: '<h2>Overview</h2><p>Plain <strong>bold</strong>, <em>italic</em>, <a href="https://example.com">link</a> and <code>code</code>.</p>',
  });
  document.body.appendChild(editor.root);
  const toolbar = createToolbar(editor);
  editor.root.insertBefore(toolbar.element, editor.contentEl);

  const failures = [];
  const steps = [
    ['heading 1', () => editor.commands.heading(1)],
    ['heading 3', () => editor.commands.heading(3)],
    ['quote', () => editor.commands.blockquote()],
    ['code block', () => editor.commands.codeBlock()],
    ['bullet list', () => editor.commands.bulletList()],
    ['numbered list', () => editor.commands.orderedList()],
    ['task list', () => editor.commands.taskList()],
    ['table', () => editor.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true })],
    ['divider', () => editor.commands.horizontalRule()],
    ...['info', 'warning', 'error', 'success', 'note'].map(type => [`panel ${type}`, () => editor.commands.insertCallout(type)]),
    ['math block', () => editor.commands.insertMath({ latex: '\\frac{a}{b} + \\sqrt{x}', type: 'block' })],
    ['math inline', () => editor.commands.insertMath({ latex: 'x^2', type: 'inline' })],
    ['chart', () => editor.insertBlockNode(createChartBlock(editor))],
    ['html block', () => editor.insertBlockNode(createHtmlBlock(editor, '<p>Custom HTML</p>'))],
    ['toc', () => editor.insertBlockNode(createTocBlock(editor))],
    ['details', () => editor.insertBlockNode(createDetailsBlock())],
    ...[
      '_insertDecorativeDivider', '_insertSectionHeading', '_insertPullQuote', '_insertSignatureBlock',
      '_insertButtonBlock', '_insertFAQBlock', '_insert2ColGrid', '_insert3ColGrid', '_insertHeroBanner',
      '_insertFeatureRow', '_insertThreeUp', '_insertCTABand', '_insertCollapsible',
    ].map(method => [method, () => toolbar[method]()]),
    ...['70-30', '30-70', '1-col'].map(layout => [`columns ${layout}`, () => toolbar._insertColumnBlock(layout)]),
  ];

  for (const [name, run] of steps) {
    caretAtEnd(editor);
    try {
      run();
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  }

  return { html: editor.getHTML(), failures };
}
