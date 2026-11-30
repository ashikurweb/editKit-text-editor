import type { EditKitEditor } from '@editkit/core';
import { buildGrid, gridCellAt, gridPositionOf, rectangularCells } from '@editkit/core';

export class TableSelection {
  readonly selectedCells: HTMLTableCellElement[] = [];
  private anchor: HTMLTableCellElement | null = null;
  private dragging = false;
  private cleanups: Array<() => void> = [];

  constructor(private readonly editor: EditKitEditor) {
    const contentEl = editor.contentEl;

    const onMouseDown = (event: MouseEvent) => {
      if (event.button !== 0) return;
      const cell = this._cellFrom(event.target);
      if (!cell) {
        this.clear();
        return;
      }
      this.anchor = cell;
      if (!event.shiftKey) this.select(cell, cell);
      else if (this.selectedCells.length) this.select(this.selectedCells[0], cell);
      else this.select(cell, cell);
      this.dragging = true;
    };

    const onMouseMove = (event: MouseEvent) => {
      if (!this.dragging || !this.anchor || !(event.buttons & 1)) return;
      const cell = this._cellFrom(event.target);
      if (!cell || cell === this.anchor) return;
      this.select(this.anchor, cell);
      event.preventDefault();
    };

    const onMouseUp = () => {
      this.dragging = false;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.shiftKey || !this.anchor) return;
      const directions: Record<string, [number, number]> = {
        ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
      };
      const delta = directions[event.key];
      if (!delta) return;
      const table = this.anchor.closest('table') as HTMLTableElement | null;
      if (!table) return;
      const grid = buildGrid(table);
      const position = gridPositionOf(grid, this.anchor);
      if (!position) return;
      const target = gridCellAt(grid, position.row + delta[0], position.col + delta[1]);
      if (!target) return;
      event.preventDefault();
      this.select(this.anchor, target);
    };

    contentEl.addEventListener('mousedown', onMouseDown);
    contentEl.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('keydown', onKeyDown);
    this.cleanups.push(
      () => contentEl.removeEventListener('mousedown', onMouseDown),
      () => contentEl.removeEventListener('mousemove', onMouseMove),
      () => document.removeEventListener('mouseup', onMouseUp),
      () => document.removeEventListener('keydown', onKeyDown),
    );
  }

  select(anchor: HTMLTableCellElement, target: HTMLTableCellElement): void {
    const table = anchor.closest('table') as HTMLTableElement | null;
    if (!table || target.closest('table') !== table) return;
    const grid = buildGrid(table);
    const bounds = (() => {
      const first = gridPositionOf(grid, anchor);
      const last = gridPositionOf(grid, target);
      if (!first || !last) return null;
      return {
        top: Math.min(first.row, last.row),
        left: Math.min(first.col, last.col),
        bottom: Math.max(first.row + first.rowSpan, last.row + last.rowSpan) - 1,
        right: Math.max(first.col + first.colSpan, last.col + last.colSpan) - 1,
      };
    })();
    if (!bounds) return;
    const cells = rectangularCells(grid, bounds);
    this.clear();
    for (const cell of cells) {
      cell.classList.add('editkit-cell-selected');
      this.selectedCells.push(cell);
    }
  }

  clear(): void {
    for (const cell of this.selectedCells) cell.classList.remove('editkit-cell-selected');
    this.selectedCells.length = 0;
    this.anchor = null;
  }

  destroy(): void {
    this.clear();
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups = [];
  }

  private _cellFrom(target: EventTarget | null): HTMLTableCellElement | null {
    const node = target as Node | null;
    const element = node?.nodeType === Node.ELEMENT_NODE ? node as HTMLElement : node?.parentElement;
    const cell = element?.closest('td,th') as HTMLTableCellElement | null;
    return cell && this.editor.contentEl.contains(cell) ? cell : null;
  }
}
