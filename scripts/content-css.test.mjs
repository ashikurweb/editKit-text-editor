import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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
  HTMLInputElement: window.HTMLInputElement,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  FileReader: window.FileReader,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: callback => setTimeout(callback, 0),
  cancelAnimationFrame: clearTimeout,
});
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.document.execCommand ??= () => false;
if (window.HTMLCanvasElement) {
  window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {} });
}

const { buildContentCss, statements, selectors } = await import('./build-content-css.mjs');
const { buildContentCorpus } = await import('./content-corpus.mjs');

const stylesDir = new URL('../packages/ui/src/styles/', import.meta.url);
const editorCss = await readFile(new URL('editor.css', stylesDir), 'utf8');
const contentCss = await readFile(new URL('content.css', stylesDir), 'utf8');

/** Every selector of every style rule, looking inside @media and @supports. */
function allSelectors(css, out = []) {
  for (const { prelude, body } of statements(css)) {
    if (prelude.startsWith('@')) {
      if (body !== null && /^@(media|supports|container|layer)\b/.test(prelude)) allSelectors(body, out);
      continue;
    }
    out.push(...selectors(prelude));
  }
  return out;
}

/** The selector with states and pseudo-elements removed, so it can be matched statically. */
function structural(selector) {
  return selector
    .replace(/::?[\w-]+\((?:[^()]|\([^()]*\))*\)/g, '')
    .replace(/::?[\w-]+/g, '')
    .trim();
}

test('content.css is generated from the current editor.css', async () => {
  assert.equal(contentCss, await buildContentCss(), 'Run `node scripts/build-content-css.mjs`.');
});

test('content.css loads no remote fonts and holds no editor chrome', () => {
  assert.doesNotMatch(contentCss, /@import/);
  assert.doesNotMatch(contentCss, /fonts\.googleapis\.com/);
  for (const chrome of ['.editkit-tb', '.editkit-toolbar', '.editkit-bubble', '.editkit-modal', '.editkit-color-picker', '.editkit-emoji-picker']) {
    assert.ok(!contentCss.includes(`${chrome}`), `content.css must not style ${chrome}`);
  }
});

test('content.css keeps the theme tokens for light and dark', () => {
  assert.match(contentCss, /\[data-editkit-theme="light"\]\s*\{/);
  assert.match(contentCss, /--editkit-table-header-bg/);
});

test('every editor.css rule that styles saved content is in content.css', () => {
  const { html, failures } = buildContentCorpus();
  assert.deepEqual(failures, [], 'Every content block should insert');

  const page = new JSDOM('<!doctype html><html><body></body></html>').window.document;
  for (const theme of ['light', 'dark']) {
    const scope = page.createElement('div');
    scope.setAttribute('data-editkit-theme', theme);
    scope.innerHTML = `<div class="editkit-content">${html}</div>`;
    page.body.appendChild(scope);
  }

  const kept = new Set(allSelectors(contentCss));
  const missing = new Set();
  for (const selector of allSelectors(editorCss)) {
    const shape = structural(selector);
    if (!shape || kept.has(selector)) continue;
    let matches = false;
    try {
      matches = page.querySelector(shape) !== null;
    } catch {
      continue;
    }
    if (matches) missing.add(selector);
  }

  assert.deepEqual([...missing], [], 'Saved content would lose these editor.css styles');
});
