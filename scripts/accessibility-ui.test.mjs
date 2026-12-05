import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
const { document } = window;
Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement });

const { Modal } = await import('../packages/ui/dist/index.js');

function createEditorStub() {
  const root = document.createElement('div');
  root.setAttribute('data-editkit-theme', 'dark');
  document.body.appendChild(root);
  return { root, getTheme: () => 'dark' };
}

test('modal traps Tab focus and restores the opener', () => {
  const editor = createEditorStub();
  const opener = document.createElement('button');
  opener.textContent = 'Open dialog';
  document.body.appendChild(opener);
  opener.focus();

  const modal = new Modal(editor, { title: 'Accessible dialog' });
  const second = document.createElement('button');
  second.textContent = 'Second action';
  modal.bodyEl.appendChild(second);
  modal.show();

  assert.equal(document.activeElement, modal.closeBtn);
  second.focus();
  modal.overlayEl.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  assert.equal(document.activeElement, modal.closeBtn);

  modal.hide();
  assert.equal(document.activeElement, opener);
  assert.equal(modal.overlayEl.getAttribute('aria-labelledby'), modal.titleEl.id);
  modal.destroy();
  opener.remove();
  editor.root.remove();
});
