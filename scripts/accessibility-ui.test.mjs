import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
const { document } = window;
Object.assign(globalThis, {
  window,
  document,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Element: window.Element,
  Node: window.Node,
  NodeFilter: window.NodeFilter,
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
const { Modal, ColorPickerPopover, EditKitToolbar, CollaborationPresenceLayer } = await import('../packages/ui/dist/index.js');

function createEditorStub() {
  const root = document.createElement('div');
  root.setAttribute('data-editkit-theme', 'dark');
  document.body.appendChild(root);
  return {
    root,
    getTheme: () => 'dark',
    commands: { setTextColor() {}, setBackgroundColor() {} },
  };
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

test('toolbar dropdowns support arrow navigation and Escape', () => {
  const editor = new EditKitEditor({ content: '<p>Text</p>' });
  document.body.appendChild(editor.root);
  const toolbar = new EditKitToolbar(editor, { features: { direction: true, statusBar: true } });
  document.body.appendChild(toolbar.element);
  assert.equal(editor.contentEl.getAttribute('aria-describedby'), 'editkit-editor-status');
  assert.equal(toolbar.element.querySelector('[data-active-key="bold"]')?.getAttribute('aria-pressed'), 'false');
  assert.equal(editor.root.querySelector('[role="status"]')?.getAttribute('aria-live'), 'polite');
  const wrap = toolbar.element.querySelector('.editkit-tb-dropdown-wrap:has([role="menu"])');
  assert.ok(wrap);
  const trigger = wrap.querySelector(':scope > button');
  const items = wrap.querySelectorAll('[role="menu"] > [role="menuitem"]');
  assert.ok(items.length >= 2);
  assert.equal(trigger.getAttribute('aria-haspopup'), 'menu');
  assert.equal(trigger.getAttribute('aria-controls'), wrap.querySelector('[role="menu"]')?.id);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');

  trigger.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.equal(document.activeElement, items[0]);
  items[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  assert.equal(document.activeElement, items[1]);
  items[1].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(document.activeElement, trigger);
  assert.equal(wrap.classList.contains('editkit-tb-dropdown-wrap--open'), false);

  toolbar.destroy();
  editor.destroy();
});

test('direction menu exposes the active mixed-direction state', () => {
  const editor = new EditKitEditor({ content: '<p>Text</p>' });
  document.body.appendChild(editor.root);
  const toolbar = new EditKitToolbar(editor, { features: { direction: true } });
  const directionItem = toolbar.element.querySelector('[data-direction-id="rtl"]');
  assert.ok(directionItem);
  assert.equal(directionItem.getAttribute('aria-current'), 'false');
  toolbar.destroy();
  editor.destroy();
});

test('color picker exposes named swatches and keyboard sliders', () => {
  const picker = new ColorPickerPopover(createEditorStub());
  const swatches = picker.element.querySelectorAll('.editkit-color-swatch-btn');
  assert.equal(swatches.length, 21);
  assert.ok(Array.from(swatches).every(swatch => swatch.getAttribute('aria-label')?.includes('#')));
  assert.ok(swatches[0].hasAttribute('aria-pressed'));

  const satVal = picker.element.querySelector('[role="slider"]');
  const before = satVal.getAttribute('aria-valuetext');
  satVal.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  assert.notEqual(satVal.getAttribute('aria-valuetext'), before);
  assert.ok(picker.element.querySelector('[aria-label="Color hue"]'));
});

test('presence layer renders accessible remote collaborator markers', () => {
  const editor = new EditKitEditor({ content: '<p>Remote text</p>' });
  document.body.appendChild(editor.root);
  const layer = new CollaborationPresenceLayer(editor);
  layer.mount();
  layer.update([{ clientId: 'remote-1', name: 'Remote User', color: '#2457d6' }]);
  const marker = layer.element.querySelector('[role="status"]');
  assert.equal(marker.textContent, 'Remote User');
  assert.equal(marker.getAttribute('aria-label'), 'Remote User is editing');
  layer.destroy();
  editor.destroy();
});

test('presence layer binds and unsubscribes from provider awareness', () => {
  const editor = new EditKitEditor({ content: '<p>Remote text</p>' });
  const layer = new CollaborationPresenceLayer(editor);
  const listeners = new Set();
  const provider = {
    onPresence(callback) {
      listeners.add(callback);
      callback([{ clientId: 'remote-2', name: 'Second User' }]);
      return () => listeners.delete(callback);
    },
  };
  const stop = layer.bind(provider);
  assert.equal(layer.element.querySelector('[role="status"]')?.textContent, 'Second User');
  stop();
  listeners.forEach(listener => listener([]));
  assert.equal(layer.element.querySelector('[role="status"]')?.textContent, 'Second User');
  layer.destroy();
  editor.destroy();
});

test('toolbar overflow moves excess controls into the more dropdown and restores on resize', () => {
  const editor = new EditKitEditor({ content: '<p>Text</p>' });
  document.body.appendChild(editor.root);
  const toolbar = new EditKitToolbar(editor, {});
  document.body.appendChild(toolbar.element);

  const leftGroup = toolbar.element.querySelector('.editkit-toolbar-group');
  const moreWrap = toolbar.element.querySelector('.editkit-tb-more-wrap');
  const moreBtn = toolbar.element.querySelector('.editkit-tb-more-btn');
  const moreMenu = toolbar.element.querySelector('.editkit-tb-more-menu');
  assert.ok(leftGroup && moreWrap && moreBtn && moreMenu);
  assert.equal(moreWrap.hidden, true);

  let currentWidth = 220;
  Object.defineProperty(toolbar.element, 'clientWidth', {
    configurable: true,
    get: () => currentWidth,
  });
  Object.defineProperty(leftGroup, 'scrollWidth', {
    configurable: true,
    get: () => (currentWidth < 900 ? 1200 : 600),
  });
  Object.defineProperty(moreWrap, 'offsetWidth', {
    configurable: true,
    get: () => 28,
  });
  Array.from(leftGroup.children).forEach((child) => {
    Object.defineProperty(child, 'offsetWidth', {
      configurable: true,
      get: () => (child.classList.contains('editkit-tb-divider') ? 1 : 32),
    });
  });

  toolbar._layoutOverflow();
  assert.equal(moreWrap.hidden, false);
  assert.ok(moreMenu.children.length > 0);
  assert.ok(leftGroup.children.length < 15);

  moreBtn.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  assert.equal(moreWrap.classList.contains('editkit-tb-dropdown-wrap--open'), true);
  assert.equal(moreBtn.getAttribute('aria-expanded'), 'true');

  currentWidth = 1000;
  toolbar._layoutOverflow();
  assert.equal(moreWrap.hidden, true);
  assert.equal(moreMenu.children.length, 0);
  assert.equal(moreWrap.classList.contains('editkit-tb-dropdown-wrap--open'), false);

  toolbar.destroy();
  editor.destroy();
});
