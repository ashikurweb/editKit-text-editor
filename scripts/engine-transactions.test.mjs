// Phase 2 engine regressions: transactions, command chains, JSON documents,
// direction and typed history events. Runs against built packages in jsdom.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
const { document } = window;
Object.assign(globalThis, {
  window,
  document,
  Node: window.Node,
  NodeFilter: window.NodeFilter,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  FileReader: window.FileReader,
  requestAnimationFrame: callback => setTimeout(callback, 0),
  cancelAnimationFrame: clearTimeout,
});
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.document.execCommand ??= () => false;

const { EditKitEditor } = await import('../packages/core/dist/index.js');

function createEditor(content = '<p>alpha</p>') {
  const editor = new EditKitEditor({ content });
  window.document.body.appendChild(editor.root);
  return editor;
}

function selectContents(editor, element) {
  if (!editor.isFocused) editor.contentEl.focus();
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

test('transact groups several mutations into one undo step', () => {
  const editor = createEditor();
  const paragraph = editor.contentEl.querySelector('p');

  editor.transact(() => {
    paragraph.textContent = 'beta';
    editor.transact(() => {
      paragraph.textContent = 'gamma';
    });
  });

  assert.ok(editor.getHTML().includes('gamma'));
  editor.commands.undo();
  assert.ok(editor.getHTML().includes('alpha'), `expected original content, got ${editor.getHTML()}`);
  editor.commands.redo();
  assert.ok(editor.getHTML().includes('gamma'), `expected redo of grouped mutation, got ${editor.getHTML()}`);
  editor.destroy();
});

test('chain runs commands as a single undoable step', () => {
  const editor = createEditor();
  selectContents(editor, editor.contentEl.querySelector('p'));

  const ran = editor.chain().bold().run();
  assert.equal(ran, true);
  assert.ok(editor.getHTML().includes('<strong>alpha</strong>'), `expected bold text, got ${editor.getHTML()}`);

  editor.commands.undo();
  assert.equal(editor.getHTML().includes('<strong>'), false, 'chain should undo in one step');
  editor.destroy();
});

test('can() reports selection-dependent commands', () => {
  const editor = createEditor();
  const can = editor.can();
  assert.equal(can.unlink(), false);
  selectContents(editor, editor.contentEl.querySelector('p'));
  assert.equal(can.bold(), true);
  assert.equal(can.heading(), true);
  assert.equal(can.link(), true);
  editor.destroy();
});

test('getJSON/setJSON round-trips a version 2 document', () => {
  const source = createEditor('<p>Hello <strong>world</strong></p><p><a href="https://example.com">Link</a></p>');
  const doc = source.getJSON();
  assert.equal(doc.type, 'doc');
  assert.equal(doc.version, 2);

  const target = createEditor('<p>placeholder</p>');
  target.setJSON(doc);
  const roundTrip = target.getJSON();
  assert.deepEqual(roundTrip, doc);
  assert.ok(target.getHTML().includes('https://example.com'));
  source.destroy();
  target.destroy();
});

test('setJSON normalizes legacy documents and rejects invalid input', () => {
  const editor = createEditor('<p>x</p>');
  editor.setJSON({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'legacy' }] }],
  });
  assert.ok(editor.getHTML().includes('legacy'));

  let message = '';
  editor.on('contentError', event => {
    message = event.message;
  });
  editor.setJSON({ type: 'paragraph' });
  assert.ok(message.length > 0, 'invalid JSON should emit contentError');
  editor.destroy();
});

test('setJSON round-trips documents with links, tables, panels and custom blocks', () => {
  const richHTML = [
    '<p>bangla</p>',
    '<h2>heading</h2>',
    '<ul class="editkit-task-list"><li class="editkit-task-item editkit-task-done">done</li></ul>',
    '<table class="editkit-table"><thead><tr><th>H</th></tr></thead><tbody><tr><td>C</td></tr></tbody></table>',
    '<figure class="editkit-image"><img src="https://example.com/a.png" alt="A"></figure>',
    '<div class="editkit-panel editkit-panel--info"><div class="editkit-panel-body"><p>Panel</p></div></div>',
    '<div class="editkit-custom-widget" data-editkit-block="htmlBlock" data-html="&lt;p&gt;raw&lt;/p&gt;"></div>',
    '<p><a href="https://example.com">Link</a></p>',
  ].join('');
  const source = createEditor(richHTML);
  const doc = source.getJSON();

  const target = createEditor('<p>placeholder</p>');
  let error = '';
  target.on('contentError', event => {
    error = event.message;
  });
  target.setJSON(doc);

  assert.equal(error, '');
  assert.deepEqual(target.getJSON(), doc);
  assert.ok(target.getHTML().includes('editkit-panel--info'));
  assert.ok(target.getHTML().includes('<table'));
  source.destroy();
  target.destroy();
});

test('Bengali and Arabic text survives formatting and undo/redo', () => {
  const editor = createEditor('<p>বাংলা مرحبا</p>');
  const paragraph = editor.contentEl.querySelector('p');
  selectContents(editor, paragraph);

  editor.commands.bold();
  assert.equal(paragraph.textContent, 'বাংলা مرحبا');
  assert.ok(editor.getHTML().includes('<strong>বাংলা مرحبا</strong>'));

  editor.commands.undo();
  assert.equal(editor.getHTML().includes('<strong>'), false);
  assert.ok(editor.getHTML().includes('বাংলা مرحبا'));
  editor.commands.redo();
  assert.ok(editor.getHTML().includes('<strong>বাংলা مرحبا</strong>'));
  editor.destroy();
});

test('setTextDirection applies dir and emits historyChange', () => {
  const editor = createEditor();
  selectContents(editor, editor.contentEl.querySelector('p'));
  let historyEvents = 0;
  editor.on('historyChange', () => {
    historyEvents++;
  });

  editor.commands.setTextDirection('rtl');
  assert.equal(editor.contentEl.querySelector('p').getAttribute('dir'), 'rtl');
  assert.ok(historyEvents > 0, 'historyChange should fire when a step is saved');

  editor.commands.setTextDirection('auto');
  assert.equal(editor.contentEl.querySelector('p').hasAttribute('dir'), false);
  editor.destroy();
});
