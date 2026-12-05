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
  HTMLButtonElement: window.HTMLButtonElement,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  FileReader: window.FileReader,
  requestAnimationFrame: callback => setTimeout(callback, 0),
  cancelAnimationFrame: clearTimeout,
});
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.document.execCommand ??= () => false;
if (window.HTMLCanvasElement) {
  window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {} });
}

const { EditKitEditor } = await import('../packages/core/dist/index.js');
const { SourceEditorModal, validateSource, formatSource } = await import('../packages/ui/dist/index.js');

function createEditor(content = '<p>hello</p>') {
  const editor = new EditKitEditor({ content });
  window.document.body.appendChild(editor.root);
  return editor;
}

test('source validation reports unclosed tags and stripped attributes', () => {
  const editor = createEditor();
  const result = validateSource('<p onclick="alert(1)"><a href="javascript:alert(1)">x</p>', html => editor.sanitize(html));
  assert.ok(result.issues.some(issue => issue.includes('Unclosed')));
  assert.ok(result.stripped.some(item => item.includes('onclick')));
  assert.ok(result.stripped.some(item => item.includes('javascript')));
  editor.destroy();
});

test('formatSource inserts line breaks and indentation', () => {
  const formatted = formatSource('<div><p>x</p></div>');
  assert.ok(formatted.includes('\n'));
  assert.ok(formatted.includes('  <p>x</p>'));
});

test('applying source sanitizes payloads as one undo step', () => {
  const editor = createEditor('<p>start</p>');
  const modal = new SourceEditorModal(editor);
  modal.show();
  const payload = '<p onclick="alert(1)">safe<img src=x onerror="alert(2)"><script>alert(3)</script></p>';
  modal.textarea.value = payload;
  const apply = modal.bodyEl.querySelector('.editkit-src-apply');
  apply.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));

  const html = editor.getHTML();
  assert.ok(html.includes('safe'));
  assert.equal(html.includes('onclick'), false);
  assert.equal(html.includes('onerror'), false);
  assert.equal(html.includes('<script'), false);

  editor.commands.undo();
  assert.ok(editor.getHTML().includes('start'), 'source apply must undo in one step');
  modal.destroy();
  editor.destroy();
});

test('source round-trips every block type in the sample document', () => {
  const source = '<h2>Title</h2><p><strong>bold</strong> and <a href="https://example.com">link</a></p><ul><li>item</li></ul><table><tr><th>H</th></tr><tr><td>C</td></tr></table><div class="editkit-panel editkit-panel--info"><div class="editkit-panel-body"><p>Panel</p></div></div>';
  const editor = createEditor(source);
  const modal = new SourceEditorModal(editor);
  modal.show();
  assert.equal(modal.textarea.value, editor.getHTML());

  const target = createEditor();
  target.setContent(modal.textarea.value);
  assert.equal(target.getHTML(), editor.getHTML());
  modal.destroy();
  editor.destroy();
  target.destroy();
});
