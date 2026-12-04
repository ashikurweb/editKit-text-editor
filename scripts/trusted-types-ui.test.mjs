// UI icon rendering must not depend on string HTML sinks.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<!doctype html><html><body></body></html>');
Object.assign(globalThis, {
  window,
  document: window.document,
  DOMParser: window.DOMParser,
  Element: window.Element,
});

const { Modal } = await import('../packages/ui/dist/index.js');

test('Modal renders its icon without assigning innerHTML', () => {
  const descriptor = Object.getOwnPropertyDescriptor(window.Element.prototype, 'innerHTML');
  assert.ok(descriptor?.set);
  Object.defineProperty(window.Element.prototype, 'innerHTML', {
    configurable: true,
    get: descriptor.get,
    set() {
      throw new Error('Trusted Types blocked an innerHTML assignment');
    },
  });

  try {
    const modal = new Modal({});
    assert.equal(modal.closeBtn.querySelector('svg')?.tagName, 'svg');
  } finally {
    Object.defineProperty(window.Element.prototype, 'innerHTML', descriptor);
  }
});
