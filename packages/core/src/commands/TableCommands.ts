// ============================================================
// EditKit — Table commands
// All table mutations live here; the editor only resolves the active table
// and commits history so every operation stays one undo step.
// ============================================================

import { focusElementContents } from '../internal/dom';
import { buildGrid, gridBounds, gridCellAt, gridPositionOf, rectangularCells } from '../internal/TableGrid';
import type {
  TableBorderOptions,
  TableCellInfo,
  TableHorizontalAlign,
  TableOptions,
  TableVerticalAlign,
} from '../types';
import type { CommandContext } from './CommandContext';

export class TableCommands {
  constructor(private readonly host: CommandContext) {}

  insertTable(options: TableOptions = {}): void {
    this.host.ensureFocus();
    const rowsCount = Math.max(1, options.rows ?? 3);
    const colsCount = Math.max(1, options.cols ?? 3);
    const withHeader = options.withHeaderRow ?? true;

    const table = document.createElement('table');
    table.classList.add('editkit-table');
    if (options.striped) table.classList.add('editkit-table--striped');

    if (withHeader) {
      const thead = document.createElement('thead');
      const headerRow = document.createElement('tr');
      for (let c = 0; c < colsCount; c++) {
        const th = document.createElement('th');
        this.host.setHTML(th, `Header ${c + 1}`);
        headerRow.appendChild(th);
      }
      thead.appendChild(headerRow);
      table.appendChild(thead);
    }

    const tbody = document.createElement('tbody');
    const startRow = withHeader ? 1 : 0;
    for (let r = startRow; r < rowsCount; r++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < colsCount; c++) {
        const td = document.createElement('td');
        this.host.setHTML(td, '<br>');
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    this.host.contentEl.classList.remove('editkit-content--empty');

    if (this._isEmpty()) {
      this.host.setHTML(this.host.contentEl, '');
      this.host.contentEl.appendChild(table);
    } else {
      const block = this.host.getActiveBlock();
      if (block && block !== this.host.contentEl) {
        if (!block.textContent || block.textContent.trim() === '') {
          block.parentNode!.insertBefore(table, block);
          block.remove();
        } else {
          block.parentNode!.insertBefore(table, block.nextSibling);
        }
      } else {
        this.host.contentEl.appendChild(table);
      }
    }

    const p = document.createElement('p');
    this.host.setHTML(p, '<br>');
    table.parentNode!.insertBefore(p, table.nextSibling);

    const firstCell = table.querySelector('td, th') as HTMLElement;
    if (firstCell) focusElementContents(firstCell, 'start');

    this.host.commit();
  }

  deleteTable(table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;

    const target = info.table;
    const p = document.createElement('p');
    this.host.setHTML(p, '<br>');
    target.parentNode!.insertBefore(p, target);
    target.remove();

    focusElementContents(p, 'end');
    this.host.commit();
  }

  addRowAbove(table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    this._addRow('above', table, cell);
  }

  addRowBelow(table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    this._addRow('below', table, cell);
  }

  deleteRow(table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    const info = this.host.resolveTableInfo(table, cell);
    if (!info) return;

    if (info.totalRows <= 1) {
      this.deleteTable(info.table);
      return;
    }

    const nextRow = (info.row.nextElementSibling || info.row.previousElementSibling) as HTMLTableRowElement | null;
    info.row.remove();
    this._fillGrid(info.table);

    if (nextRow && nextRow.cells.length > 0) {
      focusElementContents(nextRow.cells[0], 'end');
    }

    this.host.commit();
  }

  addColumnLeft(table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    this._addColumn('left', table, cell);
  }

  addColumnRight(table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    this._addColumn('right', table, cell);
  }

  deleteColumn(table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    const info = this.host.resolveTableInfo(table, cell);
    if (!info) return;

    if (info.totalCols <= 1) {
      this.deleteTable(info.table);
      return;
    }

    const grid = buildGrid(info.table);
    for (const row of Array.from(grid.rows)) {
      row[info.colIndex]?.remove();
    }

    this._redistributeFullWidth(info.table);
    this.host.commit();
  }

  toggleHeaderRow(table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;

    const target = info.table;
    const thead = target.querySelector('thead');
    if (thead) {
      const tbody = target.querySelector('tbody') || target;
      const tr = thead.querySelector('tr');
      if (tr) {
        const newTr = document.createElement('tr');
        for (const th of Array.from(tr.cells)) {
          const td = document.createElement('td');
          this.host.setHTML(td, th.innerHTML);
          newTr.appendChild(td);
        }
        tbody.insertBefore(newTr, tbody.firstChild);
      }
      thead.remove();
    } else {
      const tbody = target.querySelector('tbody') || target;
      const firstRow = tbody.querySelector('tr');
      if (firstRow) {
        const newThead = document.createElement('thead');
        const headerTr = document.createElement('tr');
        for (const cell of Array.from(firstRow.cells)) {
          const th = document.createElement('th');
          this.host.setHTML(th, cell.innerHTML.trim() === '<br>' ? 'Header' : cell.innerHTML);
          headerTr.appendChild(th);
        }
        newThead.appendChild(headerTr);
        target.insertBefore(newThead, target.firstChild);
        firstRow.remove();
      }
    }

    this.host.commit();
  }

  toggleHeaderColumn(table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;

    for (const row of Array.from(info.table.rows)) {
      if (row.parentElement?.tagName === 'THEAD') continue;
      const cell = row.cells[0];
      if (!cell) continue;

      const newTag = cell.tagName === 'TH' ? 'td' : 'th';
      const newCell = document.createElement(newTag);
      this.host.setHTML(newCell, cell.innerHTML);
      if (cell.style.cssText) newCell.style.cssText = cell.style.cssText;
      row.replaceChild(newCell, cell);
    }

    this.host.commit();
  }

  setCellBackground(color: string, cell?: HTMLTableCellElement, cells?: HTMLTableCellElement[]): void {
    const target = cell || this.host.resolveTableInfo()?.cell;
    if (!target && !cells?.length) return;
    for (const item of cells?.length ? cells : [target!]) item.style.backgroundColor = color;
    this.host.commit();
  }

  setTableBorderColor(color: string, table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    info.table.style.borderColor = color;
    for (const cell of Array.from(info.table.querySelectorAll('td, th'))) {
      (cell as HTMLElement).style.borderColor = color;
    }
    this.host.commit();
  }

  setTableBorder(options: TableBorderOptions, table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const target = info.table;
    const size = options.size ?? 'thin';
    const color = options.color || '#bbbbbb';

    target.setAttribute('data-border-size', size);
    target.setAttribute('data-border-color', color);

    if (size === 'none') {
      target.style.setProperty('border', 'none', 'important');
      for (const cell of Array.from(target.querySelectorAll('td, th'))) {
        (cell as HTMLElement).style.setProperty('border', 'none', 'important');
      }
    } else {
      const widthMap: Record<string, string> = { thin: '1px', medium: '2px', thick: '4px' };
      const borderVal = `${widthMap[size] || '1px'} solid ${color}`;
      target.style.setProperty('border', borderVal, 'important');
      for (const cell of Array.from(target.querySelectorAll('td, th'))) {
        (cell as HTMLElement).style.setProperty('border', borderVal, 'important');
      }
    }

    this.host.commit();
  }

  toggleTableFullWidth(table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const target = info.table;
    const isCurrentlyFull = target.classList.contains('editkit-table--fullwidth') || target.style.width === '100%';
    this.setTableFullWidth(!isCurrentlyFull, target);
  }

  setTableFullWidth(fullWidth: boolean, table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const target = info.table;

    if (fullWidth) {
      target.classList.add('editkit-table--fullwidth');
      target.style.width = '100%';
      target.style.maxWidth = '100%';
      target.style.minWidth = '100%';
      target.style.marginLeft = '0';
      target.style.marginRight = '0';
      target.style.tableLayout = 'fixed';
      this._redistributeFullWidth(target);
    } else {
      target.classList.remove('editkit-table--fullwidth');
      target.style.width = 'auto';
      target.style.maxWidth = '100%';
      target.style.minWidth = '360px';
      target.style.tableLayout = 'auto';

      for (const row of Array.from(target.rows)) {
        for (const cell of Array.from(row.cells)) {
          (cell as HTMLElement).style.width = '110px';
          (cell as HTMLElement).style.minWidth = '110px';
        }
      }
    }

    this.host.commit();
  }

  setTableAlignment(horizontal: TableHorizontalAlign, table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const target = info.table;
    target.setAttribute('data-align', horizontal);

    if (target.classList.contains('editkit-table--fullwidth')) {
      target.classList.remove('editkit-table--fullwidth');
      target.style.width = 'auto';
      target.style.maxWidth = '100%';
      target.style.minWidth = '360px';
      target.style.tableLayout = 'auto';
      for (const row of Array.from(target.rows)) {
        for (const cell of Array.from(row.cells)) {
          (cell as HTMLElement).style.width = '110px';
          (cell as HTMLElement).style.minWidth = '110px';
        }
      }
    }

    if (horizontal === 'center') {
      target.style.marginLeft = 'auto';
      target.style.marginRight = 'auto';
    } else if (horizontal === 'right') {
      target.style.marginLeft = 'auto';
      target.style.marginRight = '0';
    } else {
      target.style.marginLeft = '0';
      target.style.marginRight = 'auto';
    }
    this.host.commit();
  }

  setCellAlignment(
    horizontal?: TableHorizontalAlign,
    vertical?: TableVerticalAlign,
    cell?: HTMLTableCellElement,
    table?: HTMLTableElement,
    cells?: HTMLTableCellElement[],
  ): void {
    const resolved = this.host.resolveTableInfo(table, cell);
    if (!resolved && !cells?.length) return;

    const targetCells = cells?.length
      ? cells
      : cell
        ? [cell]
        : resolved?.cell
          ? [resolved.cell]
          : Array.from(resolved!.table.querySelectorAll('td, th')) as HTMLTableCellElement[];

    for (const target of targetCells) {
      if (horizontal) target.style.textAlign = horizontal;
      if (vertical) target.style.verticalAlign = vertical;
    }
    this.host.commit();
  }

  setOddRowStriping(color?: string | boolean, table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const target = info.table;
    if (color === false) {
      target.classList.remove('editkit-table--striped');
      target.style.removeProperty('--editkit-stripe-color');
      target.removeAttribute('data-stripe-color');
      for (const cell of Array.from(target.querySelectorAll('tbody tr:nth-child(even) td, tbody tr:nth-child(even) th'))) {
        (cell as HTMLElement).style.removeProperty('background-color');
      }
    } else if (typeof color === 'string') {
      target.classList.add('editkit-table--striped');
      target.setAttribute('data-stripe-color', color);
      target.style.setProperty('--editkit-stripe-color', color);
      for (const cell of Array.from(target.querySelectorAll('tbody tr:nth-child(even) td, tbody tr:nth-child(even) th'))) {
        (cell as HTMLElement).style.backgroundColor = color;
      }
    } else {
      const isStriped = target.classList.toggle('editkit-table--striped');
      if (!isStriped) {
        target.style.removeProperty('--editkit-stripe-color');
        target.removeAttribute('data-stripe-color');
      }
    }
    this.host.commit();
  }

  insertParagraphAbove(table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const p = document.createElement('p');
    this.host.setHTML(p, '<br>');
    info.table.parentNode!.insertBefore(p, info.table);
    focusElementContents(p, 'end');
    this.host.commit();
  }

  insertParagraphBelow(table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const p = document.createElement('p');
    this.host.setHTML(p, '<br>');
    if (info.table.nextSibling) {
      info.table.parentNode!.insertBefore(p, info.table.nextSibling);
    } else {
      info.table.parentNode!.appendChild(p);
    }
    focusElementContents(p, 'end');
    this.host.commit();
  }

  setColumnWidth(colIndex: number, width: number | string, table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const widthStr = typeof width === 'number' ? `${width}px` : width;

    for (const row of Array.from(info.table.rows)) {
      const cell = row.cells[colIndex];
      if (cell) cell.style.width = widthStr;
    }

    this.host.commit();
  }

  navigateCell(info: TableCellInfo, direction: 'next' | 'prev'): void {
    const cells: HTMLElement[] = [];
    for (const row of Array.from(info.table.rows)) {
      for (const cell of Array.from(row.cells)) cells.push(cell);
    }

    const currentIndex = cells.indexOf(info.cell);
    if (direction === 'next') {
      if (currentIndex === cells.length - 1) {
        this.addRowBelow();
      } else {
        focusElementContents(cells[currentIndex + 1], 'end');
      }
    } else if (currentIndex > 0) {
      focusElementContents(cells[currentIndex - 1], 'end');
    }
  }

  mergeCells(table?: HTMLTableElement, cells?: HTMLTableCellElement[]): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const selected = cells?.length ? cells : this._selectedCells(info.table);
    const grid = buildGrid(info.table);
    const bounds = gridBounds(grid, selected);
    if (!bounds) return;

    const targets = rectangularCells(grid, bounds);
    if (targets.length < 2) return;
    const anchor = targets[0];
    anchor.rowSpan = bounds.bottom - bounds.top + 1;
    anchor.colSpan = bounds.right - bounds.left + 1;

    for (const cell of targets.slice(1)) {
      const br = document.createElement('br');
      anchor.appendChild(br);
      while (cell.firstChild) anchor.appendChild(cell.firstChild);
      cell.remove();
    }
    focusElementContents(anchor, 'start');
    this.host.commit();
  }

  splitCell(table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    const info = this.host.resolveTableInfo(table, cell);
    if (!info) return;
    const target = cell || info.cell;
    if (!target || (target.colSpan <= 1 && target.rowSpan <= 1)) return;

    const grid = buildGrid(info.table);
    const position = gridPositionOf(grid, target);
    if (!position) return;

    const rowSpan = target.rowSpan;
    const colSpan = target.colSpan;
    target.removeAttribute('rowspan');
    target.removeAttribute('colspan');

    const rebuilt = buildGrid(info.table);
    for (let col = position.col + 1; col < position.col + colSpan; col++) {
      const newCell = document.createElement(target.tagName === 'TH' ? 'th' : 'td');
      this.host.setHTML(newCell, '<br>');
      this._insertCellAt(info.table.rows[position.row], col, newCell, rebuilt);
    }
    for (let row = position.row + 1; row < position.row + rowSpan; row++) {
      const targetRow = info.table.rows[row];
      if (!targetRow) continue;
      for (let col = position.col; col < position.col + colSpan; col++) {
        const updated = buildGrid(info.table);
        if (gridCellAt(updated, row, col)) continue;
        const newCell = document.createElement('td');
        this.host.setHTML(newCell, '<br>');
        this._insertCellAt(targetRow, col, newCell, updated);
      }
    }
    focusElementContents(target, 'start');
    this.host.commit();
  }

  duplicateRow(table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    const info = this.host.resolveTableInfo(table, cell);
    if (!info) return;
    const clone = info.row.cloneNode(true) as HTMLTableRowElement;
    info.row.parentNode!.insertBefore(clone, info.row.nextSibling);
    const first = clone.cells[0];
    if (first) focusElementContents(first, 'start');
    this.host.commit();
  }

  duplicateColumn(table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    const info = this.host.resolveTableInfo(table, cell);
    if (!info) return;
    const grid = buildGrid(info.table);
    const seen = new Set<HTMLTableCellElement>();
    for (const row of Array.from(info.table.rows)) {
      let source: HTMLTableCellElement | null = null;
      for (let col = 0; col < grid.rows.length && col < (grid.rows[0]?.length || 0); col++) {
        const candidate = gridCellAt(grid, row.rowIndex, col);
        if (candidate && col <= info.colIndex && col + candidate.colSpan - 1 >= info.colIndex) {
          source = candidate;
          break;
        }
      }
      if (!source || seen.has(source)) continue;
      seen.add(source);
      const clone = document.createElement(source.tagName === 'TH' ? 'th' : 'td');
      this.host.setHTML(clone, '<br>');
      this._insertCellAt(row, info.colIndex + 1, clone, buildGrid(info.table));
    }
    this._redistributeFullWidth(info.table);
    this.host.commit();
  }

  setCellPadding(value: string, table?: HTMLTableElement): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const normalized = ['compact', 'normal', 'relaxed'].includes(value) ? value : 'normal';
    info.table.setAttribute('data-padding', normalized);
    this.host.commit();
  }

  clearCells(table?: HTMLTableElement, cells?: HTMLTableCellElement[]): void {
    const info = this.host.resolveTableInfo(table);
    if (!info) return;
    const targets = cells?.length ? cells : this._selectedCells(info.table);
    if (targets.length === 0 && info.cell) targets.push(info.cell);
    for (const cell of targets) this.host.setHTML(cell, '<br>');
    this.host.commit();
  }

  pasteTableData(data: string[][], table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    const resolved = table || cell || this.host.resolveTableInfo()?.table;
    const target = resolved as HTMLTableElement | undefined;
    if (!target) return;
    const info = this.host.resolveTableInfo(target, cell);
    const grid = buildGrid(target);
    const startRow = info?.rowIndex ?? 0;
    const startCol = info?.colIndex ?? 0;
    const maxCols = Math.max(startCol, ...data.map(row => row.length));

    for (let r = 0; r < data.length; r++) {
      let rowIndex = startRow + r;
      while (target.rows.length <= rowIndex) {
        const row = document.createElement('tr');
        for (let c = 0; c < maxCols; c++) {
          const td = document.createElement('td');
          this.host.setHTML(td, '<br>');
          row.appendChild(td);
        }
        target.appendChild(row);
      }
      const row = target.rows[rowIndex];
      for (let c = 0; c < data[r].length; c++) {
        const col = startCol + c;
        let cell = gridCellAt(buildGrid(target), rowIndex, col);
        if (!cell) {
          cell = document.createElement('td');
          this.host.setHTML(cell, '<br>');
          this._insertCellAt(row, col, cell, buildGrid(target));
          cell = gridCellAt(buildGrid(target), rowIndex, col) || cell;
        }
        cell.textContent = data[r][c];
      }
    }
    this._redistributeFullWidth(target);
    this.host.commit();
  }

  private _selectedCells(table: HTMLTableElement): HTMLTableCellElement[] {
    return Array.from(table.querySelectorAll('td.editkit-cell-selected, th.editkit-cell-selected')) as HTMLTableCellElement[];
  }

  private _insertCellAt(row: HTMLTableRowElement, col: number, cell: HTMLTableCellElement, grid = buildGrid(row.closest('table') as HTMLTableElement)): void {
    const reference = grid.rows[row.rowIndex]?.find(candidate => {
      const position = gridPositionOf(grid, candidate);
      return Boolean(position && position.col > col);
    });
    if (reference) row.insertBefore(cell, reference);
    else row.appendChild(cell);
  }

  private _addRow(position: 'above' | 'below', table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    const info = this.host.resolveTableInfo(table, cell);
    if (!info) return;

    const newRow = document.createElement('tr');
    const width = this._gridWidth(info.table);
    for (let c = 0; c < width; c++) {
      const td = document.createElement('td');
      this.host.setHTML(td, '<br>');
      newRow.appendChild(td);
    }

    if (position === 'above') {
      info.row.parentNode!.insertBefore(newRow, info.row);
    } else {
      info.row.parentNode!.insertBefore(newRow, info.row.nextSibling);
    }

    this._fillGrid(info.table);
    focusElementContents(newRow.cells[0] || newRow, 'end');
    this.host.commit();
  }

  private _addColumn(position: 'left' | 'right', table?: HTMLTableElement, cell?: HTMLTableCellElement): void {
    const info = this.host.resolveTableInfo(table, cell);
    if (!info) return;

    const insertIndex = position === 'left' ? info.colIndex : info.colIndex + 1;

    for (const row of Array.from(info.table.rows)) {
      const isHeader = row.parentElement?.tagName === 'THEAD' || row.cells[0]?.tagName === 'TH';
      const newCell = document.createElement(isHeader ? 'th' : 'td');
      this.host.setHTML(newCell, isHeader ? 'Header' : '<br>');

      if (insertIndex >= row.cells.length) {
        row.appendChild(newCell);
      } else {
        row.insertBefore(newCell, row.cells[insertIndex]);
      }
    }

    this._redistributeFullWidth(info.table);
    this.host.commit();
  }

  private _gridWidth(table: HTMLTableElement): number {
    const grid = buildGrid(table);
    return Math.max(1, ...grid.rows.map(row => row.length));
  }

  private _fillGrid(table: HTMLTableElement): void {
    const width = this._gridWidth(table);
    for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex++) {
      const row = table.rows[rowIndex];
      for (let col = 0; col < width; col++) {
        if (gridCellAt(buildGrid(table), rowIndex, col)) continue;
        const cell = document.createElement('td');
        this.host.setHTML(cell, '<br>');
        this._insertCellAt(row, col, cell, buildGrid(table));
      }
    }
  }

  private _redistributeFullWidth(table: HTMLTableElement): void {
    if (!table.classList.contains('editkit-table--fullwidth') && table.style.width !== '100%') return;
    const rows = Array.from(table.rows);
    const totalCols = rows[0]?.cells.length || 1;
    const colPercent = `${(100 / totalCols).toFixed(2)}%`;
    for (const row of rows) {
      for (const cell of Array.from(row.cells)) {
        (cell as HTMLElement).style.width = colPercent;
        (cell as HTMLElement).style.minWidth = '40px';
      }
    }
  }

  private _isEmpty(): boolean {
    const contentEl = this.host.contentEl;
    if (contentEl.querySelector('table, img, hr, .editkit-columns-container, .editkit-faq-block, .editkit-button-block, .editkit-pull-quote, .editkit-section-heading-block, .editkit-hero-banner, .editkit-hero-pattern, .editkit-feature-row, .editkit-cta-band, .editkit-cta-band-pattern, .editkit-cta-band-card, .editkit-panel, .editkit-grid, .editkit-math-block, .editkit-signature-wrap, pre, blockquote, ul, ol, iframe, video, audio')) {
      return false;
    }
    const text = (contentEl.textContent || contentEl.innerText || '').replace(/[\u200B\u00A0\s]/g, '').trim();
    return !text;
  }
}
