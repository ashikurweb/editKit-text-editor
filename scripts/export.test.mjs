import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
const { document } = window;
Object.assign(globalThis, { window, document, Node: window.Node, Element: window.Element, HTMLElement: window.HTMLElement, HTMLButtonElement: window.HTMLButtonElement });

const {
  toMarkdown, fromMarkdown, toCleanHtml, toEmailHtml, toPlainText,
  editorToJSON, editorFromJSON, normalizeWordHtml, exportDocx, exportPdfViaAdapter,
} = await import('../packages/export/dist/index.js');

const options = { window };

test('Markdown export and import round-trip GFM structures', () => {
  const html = '<h2>Title</h2><p><strong>bold</strong> and <a href="https://example.com">link</a></p><ul><li>one</li><li class="editkit-task-item editkit-task-done">done</li></ul><pre data-language="ts"><code>const x = 1;</code></pre><table><tr><th>A</th></tr><tr><td>B</td></tr></table>';
  const markdown = toMarkdown(html, options);
  assert.match(markdown, /^## Title/m);
  assert.match(markdown, /\*\*bold\*\*/);
  assert.match(markdown, /- \[x\] done/);
  assert.match(markdown, /```ts/);
  assert.match(markdown, /\| A \|/);

  const back = fromMarkdown(markdown, options);
  assert.match(back, /<h2>Title<\/h2>/);
  assert.match(back, /<strong>bold<\/strong>/);
  assert.match(back, /<li class="editkit-task-item editkit-task-done">done<\/li>/);
  assert.match(back, /data-language="ts"/);
});

test('clean HTML removes editor-only classes and attributes', () => {
  const html = '<div class="editkit-panel editkit-panel--info" data-editkit-block="panel" data-keep="yes"><p class="editkit-panel-body" contenteditable="true" spellcheck="false">Panel</p></div><span data-editkit-transient="">chrome</span>';
  const clean = toCleanHtml(html, options);
  assert.equal(clean.includes('editkit-'), false);
  assert.equal(clean.includes('contenteditable'), false);
  assert.equal(clean.includes('data-editkit-transient'), false);
  assert.ok(clean.includes('data-keep="yes"'));
});

test('email HTML uses tables, inline width and no SVG', () => {
  const html = '<div class="editkit-columns-container"><div class="editkit-column-body"><p>Left</p></div><div class="editkit-column-body"><p>Right</p></div></div><svg><circle></circle></svg><div class="editkit-button-block"><a href="/x">Go</a></div>';
  const email = toEmailHtml(html, options);
  assert.match(email, /max-width:600px/);
  assert.match(email, /<table/);
  assert.equal(email.includes('<svg'), false);
  assert.match(email, /Go/);
});

test('plain text export keeps structure markers', () => {
  const html = '<h1>Title</h1><p>Paragraph</p><ul><li>One</li><li>Two</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>';
  const text = toPlainText(html, options);
  assert.match(text, /# Title/);
  assert.match(text, /- One/);
  assert.match(text, /A\tB/);
});

test('JSON export/import delegates to the editor', () => {
  const doc = { type: 'doc', version: 2, content: [] };
  const editor = {
    getJSON: () => doc,
    setJSON(value) { this.received = value; },
  };
  assert.deepEqual(editorToJSON(editor), doc);
  editorFromJSON(editor, doc);
  assert.deepEqual(editor.received, doc);
});

test('Word and Google Docs paste normalization strips mso styles and guid wrappers', () => {
  const html = '<b id="docs-internal-guid-123"><span style="mso-bidi-font-weight:normal;font-weight:bold">Word</span></b><h1 style="mso-margin-top-alt:auto">Heading</h1>';
  const normalized = normalizeWordHtml(html, options);
  assert.equal(normalized.includes('mso-'), false);
  assert.equal(normalized.includes('docs-internal-guid'), false);
  assert.match(normalized, /<h1>Heading<\/h1>/);
});

test('PDF adapter receives sanitized HTML', async () => {
  const blob = new window.Blob(['pdf']);
  const result = await exportPdfViaAdapter('<p onclick="x()">safe</p>', async safe => {
    assert.equal(safe.includes('onclick'), false);
    return blob;
  }, { ...options, sanitize: html => html.replace(/ onclick="[^"]*"/g, '') });
  assert.equal(result.filename, 'editkit-document.pdf');
  assert.equal(result.blob, blob);
});

test('DOCX export fails with a clear message when docx is not installed', async () => {
  await assert.rejects(
    exportDocx('<p>x</p>', options),
    /optional "docx" dependency/,
  );
});
