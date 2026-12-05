import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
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
  HTMLButtonElement: window.HTMLButtonElement,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  FileReader: window.FileReader,
  requestAnimationFrame: callback => setTimeout(callback, 0),
  cancelAnimationFrame: clearTimeout,
});
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.document.execCommand ??= () => false;
if (window.Range && !window.Range.prototype.getBoundingClientRect) {
  window.Range.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
}
if (window.HTMLCanvasElement) {
  window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {} });
}

const { EditKitEditor } = await import('../packages/core/dist/index.js');
const { EditKitToolbar, FindReplaceModal, createTocBlock, createDetailsBlock } = await import('../packages/ui/dist/index.js');

function createEditor(content = '<p>hello</p>') {
  const editor = new EditKitEditor({ content });
  window.document.body.appendChild(editor.root);
  return editor;
}

function caretAtEnd(editor) {
  editor.contentEl.focus();
  const node = editor.contentEl.querySelector('p')?.firstChild;
  const range = document.createRange();
  range.selectNodeContents(node);
  range.collapse(false);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

test('getStats counts English, Bengali and Arabic text', () => {
  const editor = createEditor('<p>Hello world</p><p>বাংলা ভাষা</p><p>مرحبا بالعالم</p>');
  const stats = editor.getStats();
  assert.ok(stats.words >= 6, `expected at least 6 words, got ${stats.words}`);
  assert.equal(stats.paragraphs, 3);
  assert.ok(stats.characters > 0);
  assert.equal(stats.readingTimeMinutes, 1);
  editor.destroy();
});

test('markdown block and inline shortcuts apply and undo', () => {
  const headingEditor = createEditor('<p>#</p>');
  caretAtEnd(headingEditor);
  const event = new window.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
  headingEditor.contentEl.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  assert.ok(headingEditor.getHTML().includes('<h1>'), `expected heading, got ${headingEditor.getHTML()}`);
  headingEditor.commands.undo();
  assert.ok(headingEditor.getHTML().includes('#'), 'undo should restore typed characters');
  headingEditor.destroy();

  const inlineEditor = createEditor('<p>**bold**</p>');
  caretAtEnd(inlineEditor);
  inlineEditor.contentEl.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.ok(inlineEditor.getHTML().includes('<strong>bold</strong>'), `expected strong, got ${inlineEditor.getHTML()}`);
  inlineEditor.commands.undo();
  assert.ok(inlineEditor.getHTML().includes('**bold**'), 'undo should restore typed markers');
  inlineEditor.destroy();
});

test('slash menu filters and inserts a block in one step', () => {
  const editor = createEditor('<p></p>');
  const toolbar = new EditKitToolbar(editor, { features: { slash: true } });
  const node = editor.contentEl.querySelector('p').appendChild(document.createTextNode('/head'));
  editor.contentEl.focus();
  const range = document.createRange();
  range.setStart(node, 5);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  editor.contentEl.dispatchEvent(new window.Event('input', { bubbles: true }));

  const menu = document.querySelector('.editkit-slash-menu');
  assert.ok(menu, 'slash menu should open');
  const labels = Array.from(menu.querySelectorAll('.editkit-sm-item')).map(el => el.textContent);
  assert.ok(labels.some(label => label.includes('Heading 1')), `expected Heading 1 in ${labels.join(',')}`);
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  assert.ok(editor.getHTML().includes('<h1'), `expected heading insertion, got ${editor.getHTML()}`);
  assert.equal(editor.getHTML().includes('/head'), false, 'slash query should be removed');
  toolbar.destroy();
  editor.destroy();
});

test('find and replace counts matches and replace-all is one undo step', () => {
  const editor = createEditor('<p>alpha beta alpha</p><p>alpha gamma</p>');
  const modal = new FindReplaceModal(editor);
  modal.show();
  const input = modal.findInput;
  input.value = 'alpha';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.ok(modal.counterEl.textContent.includes('3'), `expected 3 matches, got ${modal.counterEl.textContent}`);

  modal.replaceInput.value = 'omega';
  modal.replaceAllBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.equal(editor.contentEl.textContent.includes('alpha'), false);
  assert.equal((editor.contentEl.textContent.match(/omega/g) || []).length, 3);

  editor.commands.undo();
  assert.equal((editor.contentEl.textContent.match(/alpha/g) || []).length, 3, 'replace-all should undo in one step');
  modal.destroy();
  editor.destroy();
});

test('TOC gets unique heading ids and links', () => {
  const editor = createEditor('<h2>Alpha</h2><h2>Alpha</h2><h3>বাংলা</h3>');
  editor.insertBlockNode(createTocBlock(editor));
  const headings = Array.from(editor.contentEl.querySelectorAll('h2,h3'));
  assert.equal(headings[0].id, 'alpha');
  assert.equal(headings[1].id, 'alpha-1');
  assert.ok(headings[2].id.length > 0, 'Bengali heading should get a slug');
  const links = Array.from(editor.contentEl.querySelectorAll('.editkit-toc-item a')).map(a => a.getAttribute('href'));
  assert.deepEqual(links, ['#alpha', '#alpha-1', `#${headings[2].id}`]);
  editor.destroy();
});

test('collapsible block uses details/summary and stays editable', () => {
  const editor = createEditor('<p>x</p>');
  editor.insertBlockNode(createDetailsBlock());
  const details = editor.contentEl.querySelector('details.editkit-collapsible');
  assert.ok(details);
  assert.ok(details.querySelector('summary'));
  assert.ok(details.querySelector('[data-editkit-runtime-attrs]'));
  editor.destroy();
});

test('lazy highlighter stays out of the main UI bundle', () => {
  const main = readFileSync('packages/ui/dist/index.js', 'utf8');
  assert.equal(main.includes('editkit-tok-keyword'), false, 'highlighter must not be in the main bundle');
  assert.ok(existsSync('packages/ui/dist/lazy-highlight.js'), 'lazy highlighter chunk must be built');
});
