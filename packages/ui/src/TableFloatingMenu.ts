// ============================================================
// EditKit — Interactive Table Manager & Floating Overlay
// Includes:
// 1. Centered "+ Above" and "+ Below" insert buttons
// 2. Top-left corner drag grip (:::)
// 3. Header dropdown caret (v) & Full contextual dropdown menu (Image 2)
// 4. Interactive column width resizing on <th> (drag left/right to resize)
// 5. Modals for Cell Color (Image 3), Table Border (Image 4), Table Alignment (Image 5)
// ============================================================

import type { EditKitEditor, TableCellInfo } from '@editkit/core';
import { icons } from './icons';
import { TableCellColorModal } from './TableCellColorModal';
import { TableBorderModal } from './TableBorderModal';
import { TableAlignmentModal } from './TableAlignmentModal';
import { TableStripingModal } from './TableStripingModal';
import { TableSelection } from './TableSelection';

export class TableFloatingMenu {
  readonly element: HTMLElement;
  private editor: EditKitEditor;

  // Active state
  private activeTable: HTMLTableElement | null = null;
  private activeCell: HTMLTableCellElement | null = null;
  private isVisible: boolean = false;
  private hideTimeout: any = null;

  // UI Elements
  private topControlsWrap: HTMLElement;
  private bottomControlsWrap: HTMLElement;
  private cornerGrip: HTMLElement;
  private headerCaretBtn: HTMLButtonElement;
  private tableCornerResizer: HTMLElement;
  private dropdownMenuEl: HTMLElement | null = null;
  private dropdownTriggerEl: HTMLElement | null = null;
  private resizeGuideLine: HTMLElement;
  private resizeGuideLineH: HTMLElement;

  // Modals
  private cellColorModal: TableCellColorModal;
  private tableBorderModal: TableBorderModal;
  private tableAlignModal: TableAlignmentModal;
  private tableStripingModal: TableStripingModal;
  private tableSelection: TableSelection;

  // Resizer States
  private isResizing: boolean = false;
  private isRowResizing: boolean = false;
  private isCornerResizing: boolean = false;
  private resizingColIndex: number = -1;
  private resizingRowIndex: number = -1;
  private startX: number = 0;
  private startY: number = 0;
  private startWidth: number = 0;
  private startHeight: number = 0;
  private resizeTargetCell: HTMLElement | null = null;

  private _unsubscribers: (() => void)[] = [];
  private _activeDragCleanups: Set<() => void> = new Set();
  private _isDestroyed: boolean = false;

  constructor(editor: EditKitEditor) {
    this.editor = editor;

    // Modals
    this.cellColorModal = new TableCellColorModal(editor);
    this.tableBorderModal = new TableBorderModal(editor);
    this.tableAlignModal = new TableAlignmentModal(editor);
    this.tableStripingModal = new TableStripingModal(editor);
    this.tableSelection = new TableSelection(editor);

    // Root overlay container
    this.element = document.createElement('div');
    this.element.classList.add('editkit-table-overlay');

    // 1. Top Controls (+ Above)
    this.topControlsWrap = document.createElement('div');
    this.topControlsWrap.classList.add('editkit-table-top-controls');
    this.element.appendChild(this.topControlsWrap);

    // 2. Bottom Controls (+ Below)
    this.bottomControlsWrap = document.createElement('div');
    this.bottomControlsWrap.classList.add('editkit-table-bottom-controls');
    this.element.appendChild(this.bottomControlsWrap);

    // 3. Corner Grip handle
    this.cornerGrip = document.createElement('div');
    this.cornerGrip.classList.add('editkit-table-corner-grip');
    this.cornerGrip.setAttribute('title', 'Table options');
    this.cornerGrip.innerHTML = icons.grip || `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
        <circle cx="8" cy="6" r="1.5"/><circle cx="16" cy="6" r="1.5"/>
        <circle cx="8" cy="12" r="1.5"/><circle cx="16" cy="12" r="1.5"/>
        <circle cx="8" cy="18" r="1.5"/><circle cx="16" cy="18" r="1.5"/>
      </svg>
    `;
    this.cornerGrip.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this._toggleDropdown(this.cornerGrip);
    });
    this.element.appendChild(this.cornerGrip);

    // 4. Header Caret Dropdown Button (v)
    this.headerCaretBtn = document.createElement('button');
    this.headerCaretBtn.type = 'button';
    this.headerCaretBtn.classList.add('editkit-table-header-caret');
    this.headerCaretBtn.setAttribute('title', 'Table options');
    this.headerCaretBtn.innerHTML = icons.chevronDown || `
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <polyline points="6 9 12 15 18 9"/>
      </svg>
    `;
    this.headerCaretBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this._toggleDropdown(this.headerCaretBtn);
    });
    this.element.appendChild(this.headerCaretBtn);

    // 5. Bottom-Right Corner Resizer (Square Shape Resizing)
    this.tableCornerResizer = document.createElement('div');
    this.tableCornerResizer.classList.add('editkit-table-corner-resizer');
    this.tableCornerResizer.setAttribute('title', 'Resize table shape');
    this.tableCornerResizer.innerHTML = `
      <svg width="8" height="8" viewBox="0 0 10 10" fill="currentColor">
        <path d="M8 0v8H0v2h10V0H8z"/>
      </svg>
    `;
    this.tableCornerResizer.addEventListener('mousedown', (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      this._startTableCornerResize(e);
    });
    this.element.appendChild(this.tableCornerResizer);

    // 6. Vertical & Horizontal Resize guide lines
    this.resizeGuideLine = document.createElement('div');
    this.resizeGuideLine.classList.add('editkit-table-resize-guide');
    this.element.appendChild(this.resizeGuideLine);

    this.resizeGuideLineH = document.createElement('div');
    this.resizeGuideLineH.classList.add('editkit-table-resize-guide--h');
    this.element.appendChild(this.resizeGuideLineH);

    this._setupEventListeners();
    this._unsubscribers.push(this.editor.on('destroy', () => this.destroy()));
  }

  mount(container: HTMLElement): void {
    container.appendChild(this.element);
  }

  destroy(): void {
    if (this._isDestroyed) return;
    this._isDestroyed = true;
    if (this.hideTimeout) {
      clearTimeout(this.hideTimeout);
      this.hideTimeout = null;
    }
    [...this._activeDragCleanups].forEach(cleanup => cleanup());
    this._activeDragCleanups.clear();
    document.body.classList.remove('editkit-col-resizing', 'editkit-row-resizing', 'editkit-table-resizing');
    this._unsubscribers.forEach(fn => fn());
    this._unsubscribers = [];
    this.cellColorModal.destroy();
    this.tableBorderModal.destroy();
    this.tableAlignModal.destroy();
    this.tableStripingModal.destroy();
    if (this.dropdownMenuEl) {
      this.dropdownMenuEl.remove();
    }
    this.element.remove();
  }

  private _setupEventListeners(): void {
    // 1. Table selection events from editor
    const unsub = this.editor.on('tableSelect', ({ cellInfo }) => {
      if (cellInfo) {
        this.activeTable = cellInfo.table;
        this.activeCell = cellInfo.cell;
        this._updateOverlay();
      } else if (!this._isMouseOverTableOrMenu()) {
        this._scheduleHide();
      }
    });
    this._unsubscribers.push(unsub);

    // 2. Mousemove / Mouseover on editor content to detect tables
    const onContentMouseMove = (e: MouseEvent) => {
      if (this.isResizing) return;
      const target = e.target as HTMLElement;
      const table = target?.closest('table') as HTMLTableElement | null;
      if (table && this.editor.contentEl.contains(table)) {
        if (this.hideTimeout) {
          clearTimeout(this.hideTimeout);
          this.hideTimeout = null;
        }
        if (this.activeTable !== table || !this.isVisible) {
          this.activeTable = table;
          const cell = target.closest('td, th') as HTMLTableCellElement | null;
          if (cell) this.activeCell = cell;
          this._updateOverlay();
        }
      } else if (!this._isMouseOverTableOrMenu() && !this.isResizing && !this.dropdownMenuEl) {
        this._scheduleHide();
      }
    };

    this.editor.contentEl.addEventListener('mousemove', onContentMouseMove);
    this.element.addEventListener('mouseenter', () => {
      if (this.hideTimeout) {
        clearTimeout(this.hideTimeout);
        this.hideTimeout = null;
      }
    });
    this.element.addEventListener('mouseleave', () => {
      if (!this.dropdownMenuEl && !this.isResizing) {
        this._scheduleHide();
      }
    });

    // 3. Global click listener to close dropdown menu
    const onDocClick = (e: MouseEvent) => {
      if (this.dropdownMenuEl && !this.dropdownMenuEl.contains(e.target as Node) && !this.headerCaretBtn.contains(e.target as Node) && !this.cornerGrip.contains(e.target as Node)) {
        this._closeDropdown();
      }
    };
    document.addEventListener('mousedown', onDocClick);

    // 4. Scroll & wheel event handling
    const onScroll = () => {
      if (this.activeTable && this.isVisible) {
        this._updatePositionsOnly();
      }
    };
    this.editor.contentEl.addEventListener('scroll', onScroll, { passive: true });

    const onWheel = (e: WheelEvent) => {
      this.editor.contentEl.scrollTop += e.deltaY;
      this.editor.contentEl.scrollLeft += e.deltaX;
      if (this.activeTable && this.isVisible) {
        this._updatePositionsOnly();
      }
    };
    this.element.addEventListener('wheel', onWheel, { passive: true });

    window.addEventListener('resize', onScroll);
    window.addEventListener('scroll', onScroll, true);

    const onContextMenu = (e: MouseEvent) => {
      const cell = this._cellFromEvent(e);
      if (!cell) return;
      e.preventDefault();
      this.activeTable = cell.closest('table') as HTMLTableElement;
      this.activeCell = cell;
      this.show();
      this._openContextMenu(e.clientX, e.clientY);
    };

    const onTableKey = (e: KeyboardEvent) => {
      if (!this.activeCell) return;
      if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
      e.preventDefault();
      const rect = this.activeCell.getBoundingClientRect();
      this._openContextMenu(rect.left, rect.bottom);
    };

    this.editor.contentEl.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onTableKey);

    this._unsubscribers.push(() => {
      this.editor.contentEl.removeEventListener('mousemove', onContentMouseMove);
      this.editor.contentEl.removeEventListener('scroll', onScroll);
      this.editor.contentEl.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onTableKey);
      this.element.removeEventListener('wheel', onWheel);
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('scroll', onScroll, true);
    });
  }

  private _isMouseOverTableOrMenu(): boolean {
    if (this.dropdownMenuEl) return true;
    return false;
  }

  private _scheduleHide(): void {
    if (this.hideTimeout) clearTimeout(this.hideTimeout);
    this.hideTimeout = setTimeout(() => {
      const activeCell = this.editor.getActiveTableCell?.();
      if (!activeCell && !this.isResizing && !this.dropdownMenuEl) {
        this.hide();
      }
    }, 200);
  }

  show(): void {
    if (!this.isVisible) {
      this.element.classList.add('editkit-table-overlay--visible');
      this.isVisible = true;
    }
  }

  hide(): void {
    if (this.isVisible) {
      this.element.classList.remove('editkit-table-overlay--visible');
      this._closeDropdown();
      this.isVisible = false;
      this.activeTable = null;
      this.activeCell = null;
    }
  }

  // ── Overlay Position & Handle Generation ──
  private _updateOverlay(): void {
    if (!this.activeTable || !this.activeTable.isConnected) {
      this.hide();
      return;
    }

    this.show();
    this._renderControls();
    this._updatePositionsOnly();
  }

  private _renderControls(): void {
    if (!this.activeTable) return;

    const table = this.activeTable;
    // ── 1. Top Controls (+ Above Button) ──
    this.topControlsWrap.innerHTML = '';

    // "+ Above" button
    const addAboveBtn = document.createElement('button');
    addAboveBtn.type = 'button';
    addAboveBtn.className = 'editkit-table-pill-btn editkit-table-pill-btn--top';
    addAboveBtn.innerHTML = `<span>+ Above</span>`;
    addAboveBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this._addRowAt(0, 'above');
    });
    this.topControlsWrap.appendChild(addAboveBtn);

    const totalRows = table.rows.length;

    // ── 2. Bottom Controls (+ Below Button) ──
    this.bottomControlsWrap.innerHTML = '';
    const addBelowBtn = document.createElement('button');
    addBelowBtn.type = 'button';
    addBelowBtn.className = 'editkit-table-pill-btn editkit-table-pill-btn--bottom';
    addBelowBtn.innerHTML = `<span>+ Below</span>`;
    addBelowBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this._addRowAt(totalRows - 1, 'below');
    });
    this.bottomControlsWrap.appendChild(addBelowBtn);

    // ── 4. Attach Column & Row Resizers ──
    this._attachColumnResizers();
    this._attachRowResizers();
  }

  private _updatePositionsOnly(): void {
    if (!this.activeTable || !this.activeTable.isConnected) {
      this.hide();
      return;
    }
    const table = this.activeTable;
    const editorRect = this.editor.root.getBoundingClientRect();
    const tableRect = table.getBoundingClientRect();
    const contentRect = this.editor.contentEl.getBoundingClientRect();

    // 1. Check if the table is completely outside the visible content area
    if (
      tableRect.bottom <= contentRect.top + 2 ||
      tableRect.top >= contentRect.bottom - 2 ||
      tableRect.right <= contentRect.left + 2 ||
      tableRect.left >= contentRect.right - 2
    ) {
      this.topControlsWrap.style.display = 'none';
      this.bottomControlsWrap.style.display = 'none';
      this.cornerGrip.style.display = 'none';
      this.headerCaretBtn.style.display = 'none';
      this.tableCornerResizer.style.display = 'none';
      this._closeDropdown();
      return;
    }

    const tableTop = tableRect.top - editorRect.top;
    const tableLeft = tableRect.left - editorRect.left;
    const tableWidth = tableRect.width;
    const tableHeight = tableRect.height;

    // 2. Corner Grip (::: handle)
    // Check if the top-left corner is scrolled out of view or would overlap toolbar
    const cornerTop = tableRect.top - 20;
    const cornerLeft = tableRect.left - 20;
    if (cornerTop < contentRect.top || cornerTop > contentRect.bottom || cornerLeft < contentRect.left - 10) {
      this.cornerGrip.style.display = 'none';
    } else {
      this.cornerGrip.style.display = 'flex';
      this.cornerGrip.style.top = `${tableTop - 20}px`;
      this.cornerGrip.style.left = `${tableLeft - 20}px`;
    }

    // 3. Top Controls (+ Above button)
    // Top controls need at least 32px above the table top inside contentRect to not overlap toolbar
    const topControlsTop = tableRect.top - 32;
    if (topControlsTop < contentRect.top || tableRect.top > contentRect.bottom) {
      this.topControlsWrap.style.display = 'none';
    } else {
      this.topControlsWrap.style.display = 'block';
      this.topControlsWrap.style.top = `${tableTop - 18}px`;
      this.topControlsWrap.style.left = `${tableLeft}px`;
      this.topControlsWrap.style.width = `${tableWidth}px`;

      // Position "+ Above" centered
      const addAboveBtn = this.topControlsWrap.querySelector('.editkit-table-pill-btn--top') as HTMLElement;
      if (addAboveBtn) {
        addAboveBtn.style.left = `${tableWidth / 2}px`;
        addAboveBtn.style.top = '-14px';
      }

    }

    // 4. Bottom Controls (+ Below Button)
    // Needs 30px below table bottom inside contentRect
    if (tableRect.bottom + 30 > contentRect.bottom || tableRect.bottom < contentRect.top) {
      this.bottomControlsWrap.style.display = 'none';
    } else {
      this.bottomControlsWrap.style.display = 'block';
      this.bottomControlsWrap.style.top = `${tableTop + tableHeight + 10}px`;
      this.bottomControlsWrap.style.left = `${tableLeft}px`;
      this.bottomControlsWrap.style.width = `${tableWidth}px`;

      const addBelowBtn = this.bottomControlsWrap.querySelector('.editkit-table-pill-btn--bottom') as HTMLElement;
      if (addBelowBtn) {
        addBelowBtn.style.left = `${tableWidth / 2}px`;
      }
    }

    // 5. Bottom-Right Corner Resizer
    if (
      tableRect.bottom > contentRect.bottom ||
      tableRect.bottom < contentRect.top ||
      tableRect.right > contentRect.right ||
      tableRect.right < contentRect.left
    ) {
      this.tableCornerResizer.style.display = 'none';
    } else {
      this.tableCornerResizer.style.display = 'block';
      this.tableCornerResizer.style.top = `${tableTop + tableHeight - 7}px`;
      this.tableCornerResizer.style.left = `${tableLeft + tableWidth - 7}px`;
    }

    // 7. Header Caret Button (v) inside the active header cell
    const firstRow = table.rows[0];
    const activeCol = this.activeCell ? this.activeCell.cellIndex : (firstRow ? firstRow.cells.length - 1 : 0);
    const targetHeader = (firstRow && firstRow.cells[activeCol]) || firstRow?.cells[0];
    if (targetHeader) {
      const headerCellRect = targetHeader.getBoundingClientRect();
      if (
        headerCellRect.bottom <= contentRect.top + 10 ||
        headerCellRect.top >= contentRect.bottom - 10 ||
        headerCellRect.right <= contentRect.left ||
        headerCellRect.left >= contentRect.right
      ) {
        this.headerCaretBtn.style.display = 'none';
      } else {
        this.headerCaretBtn.style.display = 'flex';
        this.headerCaretBtn.style.top = `${headerCellRect.top - editorRect.top + 6}px`;
        this.headerCaretBtn.style.left = `${headerCellRect.right - editorRect.left - 26}px`;
      }
    } else {
      this.headerCaretBtn.style.display = 'none';
    }

    // 8. Update Dropdown position if open
    if (this.dropdownMenuEl && this.dropdownTriggerEl) {
      const triggerRect = this.dropdownTriggerEl.getBoundingClientRect();
      if (triggerRect.bottom <= contentRect.top || triggerRect.top >= contentRect.bottom) {
        this._closeDropdown();
      } else {
        const menuWidth = this.dropdownMenuEl.offsetWidth || 204;
        const menuHeight = this.dropdownMenuEl.offsetHeight || 260;
        const maxLeft = Math.max(8, editorRect.width - menuWidth - 8);
        const maxTop = Math.max(8, editorRect.height - menuHeight - 8);
        const left = Math.min(Math.max(triggerRect.left - editorRect.left, 8), maxLeft);
        const top = Math.min(Math.max(triggerRect.bottom - editorRect.top + 4, 8), maxTop);
        this.dropdownMenuEl.style.top = `${top}px`;
        this.dropdownMenuEl.style.left = `${left}px`;
      }
    }
  }

  // ── Column Width Resizing on <th> & <td> Columns ──
  private _attachColumnResizers(): void {
    if (!this.activeTable) return;
    const table = this.activeTable;

    for (let r = 0; r < table.rows.length; r++) {
      const row = table.rows[r];
      const isHeader = r === 0;

      // Remove existing col resizers in this row
      row.querySelectorAll('.editkit-table-col-resizer').forEach(el => el.remove());

      for (let c = 0; c < row.cells.length; c++) {
        const cell = row.cells[c] as HTMLElement;

        // Left edge divider for the very first column
        if (c === 0 && isHeader) {
          const leftResizer = document.createElement('div');
          leftResizer.className = 'editkit-table-col-resizer editkit-table-col-resizer--left';
          leftResizer.setAttribute('contenteditable', 'false');
          leftResizer.setAttribute('data-editkit-transient', '');
          leftResizer.innerHTML = `
            <span class="editkit-table-col-resizer-bar"></span>
            <span class="editkit-table-col-resizer-bar"></span>
          `;
          cell.appendChild(leftResizer);
        }

        // Right column divider handle on every cell in this column
        const resizer = document.createElement('div');
        resizer.className = 'editkit-table-col-resizer';
        resizer.setAttribute('contenteditable', 'false');
        resizer.setAttribute('data-editkit-transient', '');
        resizer.innerHTML = isHeader ? `
          <span class="editkit-table-col-resizer-tab"></span>
          <span class="editkit-table-col-resizer-bar"></span>
          <span class="editkit-table-col-resizer-bar"></span>
        ` : `
          <span class="editkit-table-col-resizer-bar" style="opacity: 0.2;"></span>
        `;

        resizer.addEventListener('mousedown', (e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          this._startColumnResize(e, c);
        });

        cell.appendChild(resizer);
      }
    }
  }

  private _startColumnResize(e: MouseEvent, colIndex: number): void {
    if (!this.activeTable) return;
    const table = this.activeTable;
    const firstRow = table.rows[0];
    if (!firstRow) return;

    this.isResizing = true;
    this.resizingColIndex = colIndex;
    this.startX = e.clientX;

    // Freeze all current column widths and set tableLayout: fixed
    const colWidths = Array.from(firstRow.cells).map(c => Math.round((c as HTMLElement).getBoundingClientRect().width));
    const totalTableWidth = colWidths.reduce((a, b) => a + b, 0);
    table.style.tableLayout = 'fixed';
    table.style.minWidth = '0px';
    table.style.maxWidth = 'none';
    table.style.width = `${totalTableWidth}px`;

    for (const row of Array.from(table.rows)) {
      for (let i = 0; i < row.cells.length; i++) {
        const c = row.cells[i] as HTMLElement;
        c.style.width = `${colWidths[i]}px`;
        c.style.minWidth = `${colWidths[i]}px`;
        c.style.boxSizing = 'border-box';
      }
    }

    const startColWidth = colWidths[colIndex];
    const editorRect = this.editor.root.getBoundingClientRect();
    const tableRect = table.getBoundingClientRect();

    // Show resize guide line
    this.resizeGuideLine.style.display = 'block';
    this.resizeGuideLine.style.top = `${tableRect.top - editorRect.top}px`;
    this.resizeGuideLine.style.height = `${tableRect.height}px`;
    this.resizeGuideLine.style.left = `${e.clientX - editorRect.left}px`;

    document.body.classList.add('editkit-col-resizing');

    const onMouseMove = (ev: MouseEvent) => {
      if (!this.isResizing || !this.activeTable) return;
      const deltaX = ev.clientX - this.startX;
      const newColWidth = Math.max(45, startColWidth + deltaX);

      // Update guide line position
      this.resizeGuideLine.style.left = `${ev.clientX - editorRect.left}px`;

      // Apply real-time column width
      for (const row of Array.from(this.activeTable.rows)) {
        const target = row.cells[colIndex];
        if (target) {
          target.style.width = `${newColWidth}px`;
          target.style.minWidth = `${newColWidth}px`;
        }
      }

      // Update total table width
      const newTableWidth = colWidths.reduce((sum, w, i) => sum + (i === colIndex ? newColWidth : w), 0);
      this.activeTable.style.width = `${newTableWidth}px`;

      this._updatePositionsOnly();
    };

    const cleanupDragListeners = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      this._activeDragCleanups.delete(cleanupDragListeners);
    };

    const onMouseUp = () => {
      if (this.isResizing) {
        this.isResizing = false;
        this.resizeGuideLine.style.display = 'none';
        document.body.classList.remove('editkit-col-resizing');

        cleanupDragListeners();

        if (this._isDestroyed) return;
        this.editor.transact(() => {});

        this._updatePositionsOnly();
      }
    };

    this._activeDragCleanups.add(cleanupDragListeners);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  // ── Corner Table Resizer (Square Shape & Proportional Table Resizing) ──
  private _startTableCornerResize(e: MouseEvent): void {
    if (!this.activeTable) return;
    const table = this.activeTable;
    const firstRow = table.rows[0];
    if (!firstRow) return;

    this.isCornerResizing = true;
    const startX = e.clientX;
    const startY = e.clientY;
    const startTableRect = table.getBoundingClientRect();
    const startTableWidth = startTableRect.width;
    const startTableHeight = startTableRect.height;

    const startColWidths = Array.from(firstRow.cells).map(c => (c as HTMLElement).getBoundingClientRect().width);
    const startRowHeights = Array.from(table.rows).map(r => (r as HTMLElement).getBoundingClientRect().height);

    table.style.tableLayout = 'fixed';
    document.body.classList.add('editkit-table-resizing');

    const onMouseMove = (ev: MouseEvent) => {
      if (!this.isCornerResizing || !this.activeTable) return;
      const deltaX = ev.clientX - startX;
      const deltaY = ev.clientY - startY;

      const newTableWidth = Math.max(180, Math.round(startTableWidth + deltaX));
      const widthRatio = newTableWidth / startTableWidth;

      this.activeTable.style.width = `${newTableWidth}px`;

      // Scale column widths proportionally
      for (const row of Array.from(this.activeTable.rows)) {
        for (let i = 0; i < row.cells.length; i++) {
          const cell = row.cells[i];
          const newColW = Math.max(40, Math.round(startColWidths[i] * widthRatio));
          cell.style.width = `${newColW}px`;
          cell.style.minWidth = `${newColW}px`;
        }
      }

      // Scale row heights proportionally if resized vertically (square/rectangle shape)
      const newTableHeight = Math.max(80, Math.round(startTableHeight + deltaY));
      const heightRatio = newTableHeight / startTableHeight;
      for (let r = 0; r < this.activeTable.rows.length; r++) {
        const row = this.activeTable.rows[r];
        const newRowH = Math.max(28, Math.round(startRowHeights[r] * heightRatio));
        row.style.height = `${newRowH}px`;
        for (const cell of Array.from(row.cells)) {
          (cell as HTMLElement).style.height = `${newRowH}px`;
        }
      }

      this._updatePositionsOnly();
    };

    const cleanupDragListeners = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      this._activeDragCleanups.delete(cleanupDragListeners);
    };

    const onMouseUp = () => {
      if (this.isCornerResizing) {
        this.isCornerResizing = false;
        document.body.classList.remove('editkit-table-resizing');

        cleanupDragListeners();

        if (this._isDestroyed) return;
        this.editor.transact(() => {});

        this._updatePositionsOnly();
      }
    };

    this._activeDragCleanups.add(cleanupDragListeners);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  // ── Row Height Resizing on Rows ──
  private _attachRowResizers(): void {
    if (!this.activeTable) return;
    const table = this.activeTable;

    for (let r = 0; r < table.rows.length; r++) {
      const row = table.rows[r];

      // Remove existing row resizers
      row.querySelectorAll('.editkit-table-row-resizer').forEach(el => el.remove());

      for (let c = 0; c < row.cells.length; c++) {
        const cell = row.cells[c] as HTMLElement;
        const resizer = document.createElement('div');
        resizer.className = 'editkit-table-row-resizer';
        resizer.setAttribute('contenteditable', 'false');
        resizer.setAttribute('data-editkit-transient', '');
        resizer.innerHTML = '<span class="editkit-table-row-resizer-line"></span>';

        resizer.addEventListener('mousedown', (e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          this._startRowResize(e, row, r);
        });

        cell.appendChild(resizer);
      }
    }
  }

  private _startRowResize(e: MouseEvent, row: HTMLTableRowElement, rowIndex: number): void {
    if (!this.activeTable) return;

    this.isRowResizing = true;
    this.resizingRowIndex = rowIndex;
    this.startY = e.clientY;
    this.startHeight = row.getBoundingClientRect().height;

    const editorRect = this.editor.root.getBoundingClientRect();
    const tableRect = this.activeTable.getBoundingClientRect();

    // Show horizontal resize guide line
    this.resizeGuideLineH.style.display = 'block';
    this.resizeGuideLineH.style.left = `${tableRect.left - editorRect.left}px`;
    this.resizeGuideLineH.style.width = `${tableRect.width}px`;
    this.resizeGuideLineH.style.top = `${e.clientY - editorRect.top}px`;

    document.body.classList.add('editkit-row-resizing');

    const onMouseMove = (ev: MouseEvent) => {
      if (!this.isRowResizing || !this.activeTable) return;
      const deltaY = ev.clientY - this.startY;
      const newHeight = Math.max(32, this.startHeight + deltaY);

      this.resizeGuideLineH.style.top = `${ev.clientY - editorRect.top}px`;

      row.style.height = `${newHeight}px`;
      for (const cell of Array.from(row.cells)) {
        (cell as HTMLElement).style.height = `${newHeight}px`;
      }

      this._updatePositionsOnly();
    };

    const cleanupDragListeners = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      this._activeDragCleanups.delete(cleanupDragListeners);
    };

    const onMouseUp = () => {
      if (this.isRowResizing) {
        this.isRowResizing = false;
        this.resizeGuideLineH.style.display = 'none';
        document.body.classList.remove('editkit-row-resizing');

        cleanupDragListeners();

        if (this._isDestroyed) return;
        this.editor.transact(() => {});

        this._updatePositionsOnly();
      }
    };

    this._activeDragCleanups.add(cleanupDragListeners);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }

  // ── Row Insertion Helper ──
  private _addRowAt(rowIndex: number, position: 'above' | 'below'): void {
    if (!this.activeTable) return;
    const table = this.activeTable;
    const firstRow = table.rows[0];
    const totalCols = firstRow?.cells.length || 3;

    const newRow = document.createElement('tr');
    newRow.style.height = '40px';
    for (let c = 0; c < totalCols; c++) {
      const td = document.createElement('td');
      td.innerHTML = '<br>';
      if (firstRow && firstRow.cells[c]) {
        td.style.width = (firstRow.cells[c] as HTMLElement).style.width || '110px';
        td.style.minWidth = (firstRow.cells[c] as HTMLElement).style.minWidth || '110px';
      }
      newRow.appendChild(td);
    }

    const refRow = table.rows[rowIndex];
    if (position === 'above') {
      refRow.parentNode!.insertBefore(newRow, refRow);
    } else {
      refRow.parentNode!.insertBefore(newRow, refRow.nextSibling);
    }

    this.editor.transact(() => {});
    this._updateOverlay();
  }

  // ── Dropdown Menu (Image 2 exact match) ──
  private _cellFromEvent(event: Event): HTMLTableCellElement | null {
    const target = event.target as Node | null;
    const element = target?.nodeType === Node.ELEMENT_NODE ? target as HTMLElement : target?.parentElement;
    const cell = element?.closest('td,th') as HTMLTableCellElement | null;
    return cell && this.editor.contentEl.contains(cell) ? cell : null;
  }

  private _openContextMenu(x: number, y: number): void {
    const editorRect = this.editor.root.getBoundingClientRect();
    const menuWidth = 204;
    const menuHeight = 260;
    const maxLeft = Math.max(8, editorRect.width - menuWidth - 8);
    const maxTop = Math.max(8, editorRect.height - menuHeight - 8);
    const left = Math.min(Math.max(x - editorRect.left, 8), maxLeft);
    const top = Math.min(Math.max(y - editorRect.top, 8), maxTop);
    const trigger = {
      getBoundingClientRect: () => ({
        bottom: editorRect.top + top - 4,
        top: editorRect.top + top - 4,
        left: editorRect.left + left,
        right: editorRect.left + left,
      }),
    } as HTMLElement;
    this._toggleDropdown(trigger);
    if (this.dropdownMenuEl) {
      this.dropdownMenuEl.style.position = 'absolute';
      this.dropdownMenuEl.style.top = `${top}px`;
      this.dropdownMenuEl.style.left = `${left}px`;
    }
  }

  private _runTableCommand(command: 'mergeCells' | 'splitCell' | 'duplicateRow' | 'duplicateColumn' | 'clearCells', ...args: unknown[]): void {
    const table = this.activeTable || undefined;
    const cell = this.activeCell || undefined;
    const selected = this.tableSelection.selectedCells.slice();
    const commands = this.editor.commands as unknown as Record<string, (...values: unknown[]) => void>;
    if (command === 'mergeCells') commands[command](table, selected);
    else if (command === 'clearCells') commands[command](table, selected);
    else commands[command](table, cell);
    this.tableSelection.clear();
    for (const arg of args) void arg;
    this._updateOverlay();
  }

  private _toggleDropdown(triggerEl: HTMLElement): void {
    if (this.dropdownMenuEl) {
      this._closeDropdown();
      return;
    }

    this.dropdownTriggerEl = triggerEl;
    this.dropdownMenuEl = document.createElement('div');
    this.dropdownMenuEl.className = 'editkit-table-dropdown-menu';

    const addItem = (parent: HTMLElement, label: string, action: () => void, isDanger?: boolean, icon?: string) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'editkit-table-dropdown-item';
      if (isDanger) item.classList.add('editkit-table-dropdown-item--danger');
      item.innerHTML = `${icon ? `<span class="editkit-table-menu-item-icon" aria-hidden="true">${icon}</span>` : ''}<span>${label}</span>`;

      item.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._closeDropdown();
        action();
      });

      parent.appendChild(item);
    };

    const setOpenSection = (activeSection: HTMLElement | null) => {
      this.dropdownMenuEl
        ?.querySelectorAll<HTMLElement>('.editkit-table-menu-section.is-open')
        .forEach(sec => {
          if (sec !== activeSection) sec.classList.remove('is-open');
        });
      if (activeSection) activeSection.classList.add('is-open');
    };

    const addSection = (
      label: string,
      icon: string,
      items: Array<{ label: string; action: () => void; danger?: boolean; icon?: string; group?: string }>,
      danger = false
    ) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'editkit-table-menu-section';
      if (danger) wrapper.classList.add('editkit-table-menu-section--danger');
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'editkit-table-menu-trigger';
      trigger.setAttribute('aria-haspopup', 'true');
      trigger.innerHTML = `<span class="editkit-table-menu-icon" aria-hidden="true">${icon}</span><span>${label}</span><span class="editkit-table-menu-chevron" aria-hidden="true">${icons.chevronRight}</span>`;
      const submenu = document.createElement('div');
      submenu.className = 'editkit-table-submenu';
      submenu.setAttribute('role', 'menu');
      let lastGroup: string | undefined;
      for (const item of items) {
        if (item.group && item.group !== lastGroup) {
          const groupHeader = document.createElement('div');
          groupHeader.className = 'editkit-table-submenu-group';
          groupHeader.textContent = item.group;
          submenu.appendChild(groupHeader);
          lastGroup = item.group;
        }
        addItem(submenu, item.label, item.action, item.danger, item.icon);
      }
      wrapper.addEventListener('mouseenter', () => setOpenSection(wrapper));
      trigger.addEventListener('focus', () => setOpenSection(wrapper));
      wrapper.append(trigger, submenu);
      this.dropdownMenuEl!.appendChild(wrapper);
    };

    const isFull = this.activeTable ? (this.activeTable.classList.contains('editkit-table--fullwidth') || this.activeTable.style.width === '100%') : false;

    addSection('Insert', icons.plus, [
      { group: 'ROWS', label: 'Row above', icon: icons.rowAbove, action: () => { this.editor.commands.addRowAbove(this.activeTable || undefined, this.activeCell || undefined); this._updateOverlay(); } },
      { group: 'ROWS', label: 'Row below', icon: icons.rowBelow, action: () => { this.editor.commands.addRowBelow(this.activeTable || undefined, this.activeCell || undefined); this._updateOverlay(); } },
      { group: 'COLUMNS', label: 'Column left', icon: icons.colLeft, action: () => { this.editor.commands.addColumnLeft(this.activeTable || undefined, this.activeCell || undefined); this._updateOverlay(); } },
      { group: 'COLUMNS', label: 'Column right', icon: icons.colRight, action: () => { this.editor.commands.addColumnRight(this.activeTable || undefined, this.activeCell || undefined); this._updateOverlay(); } },
      { group: 'AROUND', label: 'Paragraph above', icon: icons.paragraph, action: () => this.editor.commands.insertParagraphAboveTable(this.activeTable || undefined) },
      { group: 'AROUND', label: 'Paragraph below', icon: icons.paragraph, action: () => this.editor.commands.insertParagraphBelowTable(this.activeTable || undefined) },
    ]);

    addSection('Alignment', icons.alignLeft, [
      { group: 'TABLE', label: 'Align left', icon: icons.alignLeft, action: () => this.tableAlignModal.show(this.activeTable || undefined, undefined, 'table') },
      { group: 'TABLE', label: 'Align center', icon: icons.alignCenter, action: () => this.tableAlignModal.show(this.activeTable || undefined, undefined, 'table') },
      { group: 'TABLE', label: 'Align right', icon: icons.alignRight, action: () => this.tableAlignModal.show(this.activeTable || undefined, undefined, 'table') },
      { group: 'CELL', label: 'Align top', icon: icons.cellAlignTop, action: () => this.tableAlignModal.show(this.activeTable || undefined, this.activeCell || undefined, 'cell') },
      { group: 'CELL', label: 'Align middle', icon: icons.cellAlignMiddle, action: () => this.tableAlignModal.show(this.activeTable || undefined, this.activeCell || undefined, 'cell') },
      { group: 'CELL', label: 'Align bottom', icon: icons.cellAlignBottom, action: () => this.tableAlignModal.show(this.activeTable || undefined, this.activeCell || undefined, 'cell') },
    ]);

    addSection('Style', icons.palette, [
      { label: 'Background', icon: icons.palette, action: () => this.cellColorModal.show(this.activeCell || undefined) },
      { label: 'Border', icon: icons.table, action: () => this.tableBorderModal.show(this.activeTable || undefined) },
      { label: 'Row striping', icon: icons.table, action: () => this.tableStripingModal.show(this.activeTable || undefined) },
    ]);

    // Row/column header toggles
    const hasHeaderRow = this.activeTable ? Boolean(this.activeTable.querySelector('thead')) : false;
    const firstCell = this.activeTable?.rows[0]?.cells[0];
    const hasHeaderCol = this.activeTable ? (firstCell?.tagName === 'TH' && !hasHeaderRow) : false;
    addSection('Headers', icons.headingLetter, [
      { label: hasHeaderRow ? 'Remove row header' : 'Add row header', icon: icons.headingLetter, action: () => { this.editor.commands.toggleHeaderRow(this.activeTable || undefined); this._updateOverlay(); } },
      { label: hasHeaderCol ? 'Remove column header' : 'Add column header', icon: icons.headingLetter, action: () => { this.editor.commands.toggleHeaderColumn(this.activeTable || undefined); this._updateOverlay(); } },
    ]);

    addSection('Delete', icons.trash, [
      { label: 'Delete column', icon: icons.columnsGrid, action: () => { this.editor.commands.deleteColumn(this.activeTable || undefined, this.activeCell || undefined); this._updateOverlay(); } },
      { label: 'Delete row', icon: icons.rowsGrid, action: () => { this.editor.commands.deleteRow(this.activeTable || undefined, this.activeCell || undefined); this._updateOverlay(); } },
      { label: 'Delete table', icon: icons.trash, action: () => { this.editor.commands.deleteTable(this.activeTable || undefined); this.hide(); } },
    ], true);

    const fullWidthItem = document.createElement('button');
    fullWidthItem.type = 'button';
    fullWidthItem.className = 'editkit-table-menu-toggle';
    fullWidthItem.innerHTML = `<span class="editkit-table-menu-icon" aria-hidden="true">${icons.fullscreen}</span><span>Full width</span><span class="editkit-table-toggle${isFull ? ' is-on' : ''}" aria-hidden="true"><i></i></span>`;
    fullWidthItem.addEventListener('mouseenter', () => setOpenSection(null));
    fullWidthItem.addEventListener('click', () => {
      if (this.activeTable) this.editor.commands.toggleTableFullWidth(this.activeTable);
      else this.editor.commands.toggleTableFullWidth();
      this._closeDropdown();
      requestAnimationFrame(() => this._updateOverlay());
    });
    this.dropdownMenuEl.appendChild(fullWidthItem);

    // Position Dropdown below trigger
    const triggerRect = triggerEl.getBoundingClientRect();
    const editorRect = this.editor.root.getBoundingClientRect();

    let top = triggerRect.bottom - editorRect.top + 4;
    let left = triggerRect.left - editorRect.left;

    this.dropdownMenuEl.style.top = `${top}px`;
    this.dropdownMenuEl.style.left = `${left}px`;

    this.element.appendChild(this.dropdownMenuEl);
  }

  private _closeDropdown(): void {
    if (this.dropdownMenuEl) {
      this.dropdownMenuEl.remove();
      this.dropdownMenuEl = null;
    }
    this.dropdownTriggerEl = null;
  }
}
