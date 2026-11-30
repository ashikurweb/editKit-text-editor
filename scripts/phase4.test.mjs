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
  HTMLTableElement: window.HTMLTableElement,
  HTMLTableRowElement: window.HTMLTableRowElement,
  HTMLTableCellElement: window.HTMLTableCellElement,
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

const { EditKitEditor, buildGrid, gridCellAt } = await import('../packages/core/dist/index.js');

function createEditor(content) {
  const editor = new EditKitEditor({ content });
  window.document.body.appendChild(editor.root);
  return editor;
}

function selectCell(cell) {
  editorFocus(cell);
  const range = document.createRange();
  range.selectNodeContents(cell);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function editorFocus(node) {
  (node.closest('.editkit') || node.ownerDocument.body).querySelector('.editkit-content')?.focus();
}

function paste(editor, data) {
  const event = new window.Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { items: null, files: [], getData: type => data[type] ?? '' },
  });
  editor.contentEl.dispatchEvent(event);
  return event;
}

test('grid map resolves colspan and rowspan', () => {
  const editor = createEditor('<table><tr><td rowspan="2" colspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></table>');
  const table = editor.contentEl.querySelector('table');
  const grid = buildGrid(table);
  assert.equal(gridCellAt(grid, 0, 0).textContent, 'A');
  assert.equal(gridCellAt(grid, 1, 1), gridCellAt(grid, 0, 0));
  assert.equal(gridCellAt(grid, 0, 2).textContent, 'B');
  assert.equal(gridCellAt(grid, 1, 2).textContent, 'C');
  editor.destroy();
});

test('merge and split a rectangular cell range round-trip', () => {
  const editor = createEditor('<table><tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table>');
  const table = editor.contentEl.querySelector('table');
  const cells = Array.from(table.querySelectorAll('td'));
  editor.commands.mergeCells(table, cells);
  const merged = table.querySelectorAll('td');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].colSpan, 2);
  assert.equal(merged[0].rowSpan, 2);
  assert.ok(merged[0].textContent.includes('1'));
  assert.ok(merged[0].textContent.includes('4'));

  editor.commands.splitCell(table, merged[0]);
  assert.equal(table.querySelectorAll('td').length, 4);
  assert.equal(table.querySelectorAll('[colspan],[rowspan]').length, 0);
  editor.destroy();
});

test('delete row through a rowspan keeps the table valid', () => {
  const editor = createEditor('<table><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></table>');
  const table = editor.contentEl.querySelector('table');
  const secondCell = table.rows[1].cells[0];
  selectCell(secondCell);
  editor.commands.deleteRow(table, secondCell);
  assert.equal(table.rows.length, 1);
  assert.equal(buildGrid(table).rows[0].filter(Boolean).length, 2);
  editor.destroy();
});

test('add/delete rows around merged cells keep a rectangular grid', () => {
  const editor = createEditor('<table><tr><td>1</td><td>2</td><td>3</td></tr><tr><td>4</td><td>5</td><td>6</td></tr><tr><td>7</td><td>8</td><td>9</td></tr></table>');
  let table = editor.contentEl.querySelector('table');
  const cells = Array.from(table.querySelectorAll('td'));
  editor.commands.mergeCells(table, [cells[0], cells[1], cells[3], cells[4]]);
  table = editor.contentEl.querySelector('table');
  editor.commands.addRowBelow(table, table.rows[1].cells[1]);
  table = editor.contentEl.querySelector('table');
  editor.commands.deleteRow(table, table.rows[3].cells[0]);
  table = editor.contentEl.querySelector('table');
  const grid = buildGrid(table);
  assert.ok(grid.rows.every(row => row.filter(Boolean).length === grid.rows[0].length), `invalid grid: ${JSON.stringify(grid.rows.map(row => row.filter(Boolean).length))}`);
  editor.destroy();
});

test('duplicate row and column preserve spans', () => {
  const editor = createEditor('<table><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></table>');
  const table = editor.contentEl.querySelector('table');
  editor.commands.duplicateRow(table, table.rows[0].cells[1]);
  assert.equal(table.rows.length, 3);
  editor.commands.duplicateColumn(table, table.rows[0].cells[1]);
  const grid = buildGrid(table);
  assert.ok(grid.rows[0].length >= 3);
  editor.destroy();
});

test('TSV paste fills cells and outside-table paste creates a table', () => {
  const inside = createEditor('<table><tr><td></td><td></td></tr></table>');
  const table = inside.contentEl.querySelector('table');
  selectCell(table.rows[0].cells[0]);
  paste(inside, { 'text/plain': 'x\ty\nz\tw' });
  assert.equal(table.rows[0].cells[0].textContent, 'x');
  assert.equal(table.rows[1].cells[1].textContent, 'w');
  inside.commands.undo();
  const restored = inside.contentEl.querySelector('table');
  assert.notEqual(restored.rows[0].cells[0].textContent, 'x');
  inside.destroy();

  const outside = createEditor('<p>here</p>');
  const p = outside.contentEl.querySelector('p');
  const range = document.createRange();
  range.selectNodeContents(p);
  range.collapse(false);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  paste(outside, { 'text/plain': 'a\tb\nc\td' });
  assert.ok(outside.contentEl.querySelector('table'), 'TSV outside a table should create one');
  assert.equal(outside.contentEl.querySelector('table').textContent.includes('a'), true);
  outside.destroy();
});

test('each table operation is its own undo step', () => {
  const editor = createEditor('<table><tr><td>A</td><td>B</td></tr></table>');
  const table = editor.contentEl.querySelector('table');
  editor.commands.setCellPadding('relaxed', table);
  assert.equal(table.getAttribute('data-padding'), 'relaxed');
  editor.commands.undo();
  let current = editor.contentEl.querySelector('table');
  assert.equal(current.getAttribute('data-padding'), null);
  editor.commands.duplicateColumn(current, current.rows[0].cells[0]);
  assert.ok(buildGrid(editor.contentEl.querySelector('table')).rows[0].length >= 3);
  editor.commands.undo();
  current = editor.contentEl.querySelector('table');
  assert.equal(buildGrid(current).rows[0].length, 2);
  editor.destroy();
});

test('transient cell selection is excluded from saved HTML', () => {
  const editor = createEditor('<table><tr><td>A</td><td>B</td></tr></table>');
  const cell = editor.contentEl.querySelector('td');
  cell.classList.add('editkit-cell-selected');
  assert.equal(editor.getHTML().includes('editkit-cell-selected'), false);
  editor.destroy();
});
