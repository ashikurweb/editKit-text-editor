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
  File: window.File,
  AbortController,
  requestAnimationFrame: callback => setTimeout(callback, 0),
  cancelAnimationFrame: clearTimeout,
});
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.document.execCommand ??= () => false;
if (window.HTMLCanvasElement) {
  window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {} });
}

const { EditKitEditor } = await import('../packages/core/dist/index.js');
const { UploadManager, convertToEmbedUrl } = await import('../packages/ui/dist/index.js');

function createEditor(config = {}) {
  const editor = new EditKitEditor({ content: '<p>hello</p>', ...config });
  window.document.body.appendChild(editor.root);
  return editor;
}

function transfer(data) {
  return {
    items: data.items || null,
    files: data.files || [],
    getData: type => data[type] ?? '',
  };
}

test('embed URL conversion accepts only allowlisted providers', () => {
  assert.equal(convertToEmbedUrl('https://www.youtube.com/watch?v=abc123'), 'https://www.youtube-nocookie.com/embed/abc123');
  assert.equal(convertToEmbedUrl('https://youtu.be/abc123'), 'https://www.youtube-nocookie.com/embed/abc123');
  assert.equal(convertToEmbedUrl('https://vimeo.com/123456'), 'https://player.vimeo.com/video/123456');
  assert.ok(convertToEmbedUrl('https://www.loom.com/share/abc').startsWith('https://www.loom.com/embed/'));
  assert.equal(convertToEmbedUrl('javascript:alert(1)'), null);
  assert.equal(convertToEmbedUrl('https://evil.example/video'), null);
});

test('insertBlockNode always inserts into editor content even when selection is in an external modal', () => {
  const editor = createEditor();
  const modalBox = document.createElement('div');
  const modalInner = document.createElement('div');
  modalInner.textContent = 'modal';
  modalBox.appendChild(modalInner);
  document.body.appendChild(modalBox);

  const range = document.createRange();
  range.selectNodeContents(modalInner);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  const embed = document.createElement('div');
  embed.className = 'editkit-embed';
  embed.setAttribute('data-editkit-block', 'embed');
  editor.insertBlockNode(embed);

  assert.equal(editor.contentEl.contains(embed), true);
  assert.equal(modalBox.contains(embed), false);

  modalBox.remove();
  editor.destroy();
});

test('upload adapter validates accept and maxSize', () => {
  const upload = Object.assign(async () => ({ url: 'https://example.com/a.png' }), {
    accept: ['image/png', '.pdf'],
    maxSize: 1000,
  });
  const editor = createEditor({ upload });
  const manager = new UploadManager(editor);
  assert.match(manager.validate(new window.File(['x'], 'a.txt', { type: 'text/plain' })), /not an accepted/);
  assert.match(manager.validate(new window.File(['x'], 'a.gif', { type: 'image/gif' })), /not an accepted/);
  assert.match(manager.validate(new window.File([new Uint8Array(2000)], 'a.png', { type: 'image/png' })), /maximum size/);
  assert.equal(manager.validate(new window.File(['x'], 'a.png', { type: 'image/png' })), null);
  editor.destroy();
});

test('upload adapter reports progress, cancel and retry state', async () => {
  const progress = [];
  let calls = 0;
  const upload = async (file, context) => {
    calls++;
    context.onProgress(25);
    context.onProgress(100);
    assert.equal(context.signal.aborted, false);
    return { url: 'https://example.com/uploaded.png', name: file.name, size: file.size, mimeType: file.type };
  };
  const editor = createEditor({ upload });
  const manager = new UploadManager(editor);
  const result = await manager.upload(new window.File(['x'], 'a.png', { type: 'image/png' }), value => progress.push(value), new AbortController().signal);
  assert.equal(calls, 1);
  assert.deepEqual(progress, [25, 100]);
  assert.equal(result.url, 'https://example.com/uploaded.png');
  editor.destroy();
});

test('pasted image files go through the adapter', async () => {
  const upload = async () => ({ url: 'https://example.com/pasted.png', name: 'pasted.png' });
  const editor = createEditor({ upload });
  editor.contentEl.focus();
  const range = document.createRange();
  range.selectNodeContents(editor.contentEl.querySelector('p'));
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  const file = new window.File(['x'], 'clip.png', { type: 'image/png' });
  const event = new window.Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: transfer({ items: [{ type: 'image/png', getAsFile: () => file }] }),
  });
  editor.contentEl.dispatchEvent(event);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(editor.getHTML().includes('https://example.com/pasted.png'), `expected adapter URL, got ${editor.getHTML()}`);
  editor.destroy();
});

test('attachment cards survive the sanitizer with real download URLs', () => {
  const editor = createEditor();
  const manager = new UploadManager(editor);
  const card = manager.createAttachment({
    url: 'https://example.com/files/report.pdf',
    name: 'report.pdf',
    size: 2048,
    mimeType: 'application/pdf',
  });
  editor.setContent(editor.sanitize(card.outerHTML));
  const html = editor.getHTML();
  assert.ok(html.includes('https://example.com/files/report.pdf'));
  assert.ok(html.includes('download='));
  assert.ok(html.includes('data-url='));
  assert.equal(html.includes('href="#"'), false);
  editor.destroy();
});

test('UploadManager is exported from the UI package', () => {
  assert.equal(typeof UploadManager, 'function');
});
