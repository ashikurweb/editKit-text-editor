// Vue controlled-value regression coverage for caret preservation.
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
  SVGElement: window.SVGElement,
  Text: window.Text,
  Comment: window.Comment,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  FileReader: window.FileReader,
  requestAnimationFrame: callback => setTimeout(callback, 0),
  cancelAnimationFrame: clearTimeout,
});
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.document.execCommand ??= () => false;

const { createApp, h, nextTick, ref } = await import('../packages/vue/node_modules/vue/index.js');
const { EditKitEditor } = await import('../packages/vue/dist/index.js');

test('Vue controlled modelValue update preserves the caret', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = ref('<p>caret position</p>');
  const componentRef = ref(null);

  const app = createApp({
    setup() {
      return () => h(EditKitEditor, {
        ref: componentRef,
        modelValue: model.value,
        'onUpdate:modelValue': value => { model.value = value; },
        showToolbar: false,
        bubbleMenu: false,
        tableMenu: false,
        imageMenu: false,
      });
    },
  });
  app.mount(host);
  await nextTick();

  const editor = componentRef.value.getEditor();
  const text = editor.contentEl.querySelector('p').firstChild;
  editor.contentEl.focus();
  const selection = window.getSelection();
  const range = document.createRange();
  range.setStart(text, 5);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);

  model.value = '<p><strong>caret update</strong></p>';
  await nextTick();
  await nextTick();

  const restored = window.getSelection();
  assert.equal(editor.getHTML(), '<p><strong>caret update</strong></p>');
  assert.equal(restored.anchorNode.nodeType, Node.TEXT_NODE);
  assert.equal(restored.anchorNode.textContent, 'caret update');
  assert.equal(restored.anchorOffset, 5);

  app.unmount();
  host.remove();
});

test('Vue defers external model updates during IME composition', async () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const model = ref('<p>local</p>');
  const componentRef = ref(null);

  const app = createApp({
    setup() {
      return () => h(EditKitEditor, {
        ref: componentRef,
        modelValue: model.value,
        'onUpdate:modelValue': value => { model.value = value; },
        showToolbar: false,
        bubbleMenu: false,
        tableMenu: false,
        imageMenu: false,
      });
    },
  });
  app.mount(host);
  await nextTick();

  const editor = componentRef.value.getEditor();
  editor.contentEl.dispatchEvent(new window.CompositionEvent('compositionstart', { bubbles: true }));
  model.value = '<p>external</p>';
  await nextTick();
  assert.equal(editor.getHTML(), '<p>local</p>');

  editor.contentEl.dispatchEvent(new window.CompositionEvent('compositionend', { bubbles: true }));
  await nextTick();
  await new Promise(resolve => queueMicrotask(resolve));
  assert.equal(editor.getHTML(), '<p>external</p>');

  app.unmount();
  host.remove();
});
