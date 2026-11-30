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
if (window.HTMLCanvasElement) {
  window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {} });
}

const { EditKitEditor } = await import('../packages/core/dist/index.js');
const {
  createChartBlock, readChartDataset, renderChart,
  createHtmlBlock, hydrateHtmlBlocks, formatMathFormula, hydrateBlockControls,
} = await import('../packages/ui/dist/index.js');

function createEditor(content = '<p>x</p>') {
  const editor = new EditKitEditor({ content });
  window.document.body.appendChild(editor.root);
  return editor;
}

test('chart dataset round-trips and renders SVG', () => {
  const editor = createEditor();
  const dataset = { type: 'line', labels: ['A', 'B'], values: [3, 7], colors: ['#f00', '#0f0'] };
  editor.insertBlockNode(createChartBlock(editor, dataset));
  const figure = editor.contentEl.querySelector('.editkit-chart-block');
  assert.deepEqual(readChartDataset(figure), dataset);
  renderChart(figure);
  assert.ok(figure.querySelector('svg polyline'));
  assert.ok(editor.getHTML().includes('data-chart-data='));

  const doc = editor.getJSON();
  const target = createEditor();
  target.setJSON(doc);
  const restored = target.contentEl.querySelector('.editkit-chart-block');
  assert.deepEqual(readChartDataset(restored), dataset);
  editor.destroy();
  target.destroy();
});

test('legacy chart markup still renders', () => {
  const editor = createEditor('<figure class="editkit-chart-block" data-editkit-chart="bar"><figcaption class="editkit-chart-title">Old</figcaption><div class="editkit-chart-plot"><div class="editkit-chart-column"><span class="editkit-chart-bar"></span></div></div></figure>');
  const figure = editor.contentEl.querySelector('.editkit-chart-block');
  assert.equal(readChartDataset(figure), null);
  renderChart(figure);
  assert.ok(figure.querySelector('.editkit-chart-column'), 'legacy markup must remain untouched');
  editor.destroy();
});

test('HTML block srcdoc is sanitized and never saved', () => {
  const editor = createEditor();
  const block = createHtmlBlock(editor, '<p onclick="alert(1)">Safe</p><script>alert(2)</script><img src=x onerror="alert(3)">');
  editor.insertBlockNode(block);
  const iframe = editor.contentEl.querySelector('.editkit-html-block iframe');
  assert.ok(iframe);
  assert.equal(iframe.getAttribute('sandbox'), '');
  assert.equal(iframe.hasAttribute('data-editkit-transient'), true);
  assert.ok(iframe.srcdoc.includes('Safe'));
  assert.equal(iframe.srcdoc.includes('onclick'), false);
  assert.equal(iframe.srcdoc.includes('onerror'), false);
  assert.equal(iframe.srcdoc.includes('<script'), false);
  assert.equal(editor.getHTML().includes('srcdoc='), false);

  editor.setContent(block.outerHTML);
  hydrateHtmlBlocks(editor);
  const rebuilt = editor.contentEl.querySelector('.editkit-html-block iframe');
  assert.ok(rebuilt);
  assert.equal(rebuilt.getAttribute('sandbox'), '');
  editor.destroy();
});

test('math renderer covers matrices and delimiters', () => {
  const html = formatMathFormula('\\left[\\begin{matrix}1&2\\\\3&4\\end{matrix}\\right]');
  assert.ok(html.includes('editkit-math-matrix'));
  assert.ok(html.includes('editkit-math-bracket'));
  const editor = createEditor();
  editor.commands.insertMath({ latex: '\\begin{matrix}a&b\\\\c&d\\end{matrix}', type: 'block' });
  assert.ok(editor.getHTML().includes('editkit-math-matrix'));
  editor.destroy();
});

test('shared block controls add, duplicate and delete in one undo step', () => {
  const editor = createEditor();
  editor.insertBlockNode(createChartBlock(editor));
  hydrateBlockControls(editor);
  const block = editor.contentEl.querySelector('.editkit-chart-block');
  const controls = block.querySelector('.editkit-block-controls');
  assert.ok(controls);
  assert.equal(controls.querySelectorAll('button').length, 6);
  assert.equal(editor.getHTML().includes('editkit-block-controls'), false);

  const duplicate = controls.querySelectorAll('button')[2];
  duplicate.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  assert.equal(editor.contentEl.querySelectorAll('.editkit-chart-block').length, 2);
  editor.commands.undo();
  assert.equal(editor.contentEl.querySelectorAll('.editkit-chart-block').length, 1);
  editor.destroy();
});
