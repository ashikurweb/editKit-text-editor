import { performance } from 'node:perf_hooks';
import { statSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
Object.assign(globalThis, {
  window,
  document: window.document,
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

function percentile(values, percentileValue) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * percentileValue) - 1)] ?? 0;
}

function measure(name, iterations, operation) {
  const values = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    operation(i);
    values.push(performance.now() - start);
  }
  return { name, iterations, medianMs: percentile(values, 0.5), p95Ms: percentile(values, 0.95), maxMs: Math.max(...values) };
}

const largeContent = `<p>${'EditKit benchmark text '.repeat(100)}</p>`.repeat(100);
const heapBefore = process.memoryUsage().heapUsed;
const editor = new EditKitEditor({ content: largeContent });
document.body.appendChild(editor.root);
const results = [
  measure('initialization-large-document', 10, () => {
    const instance = new EditKitEditor({ content: largeContent });
    instance.destroy();
  }),
  measure('getHTML-large-document', 30, () => editor.getHTML()),
  measure('setContent-large-document', 10, () => editor.setContent(largeContent)),
  measure('transaction-formatting', 30, () => editor.transact(() => editor.commands.bold())),
  measure('table-rendering', 10, () => editor.commands.insertTable({ rows: 10, cols: 10, withHeaderRow: true })),
];
editor.destroy();

const bundleFiles = ['packages/core/dist/index.js', 'packages/ui/dist/index.js'];
const bundles = bundleFiles.map(file => {
  const bytes = readFileSync(file);
  return { file, bytes: statSync(file).size, gzipBytes: gzipSync(bytes).length };
});

console.log(JSON.stringify({
  generatedAt: new Date().toISOString(),
  runtime: process.version,
  memory: { heapDeltaMb: (process.memoryUsage().heapUsed - heapBefore) / 1024 / 1024 },
  bundles,
  results,
}, null, 2));
