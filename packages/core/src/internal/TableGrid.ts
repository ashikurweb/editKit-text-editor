export interface GridPosition {
  cell: HTMLTableCellElement;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

export interface TableGrid {
  rows: HTMLTableCellElement[][];
  positions: GridPosition[];
}

export function buildGrid(table: HTMLTableElement): TableGrid {
  const rows: HTMLTableCellElement[][] = table.rows.length ? Array.from(table.rows, () => []) : [];
  const positions: GridPosition[] = [];

  for (let rowIndex = 0; rowIndex < table.rows.length; rowIndex++) {
    const row = table.rows[rowIndex];
    let colIndex = 0;
    for (const cell of Array.from(row.cells)) {
      while (rows[rowIndex][colIndex]) colIndex++;
      const rowSpan = Math.max(1, cell.rowSpan || 1);
      const colSpan = Math.max(1, cell.colSpan || 1);
      for (let r = rowIndex; r < Math.min(rowIndex + rowSpan, rows.length); r++) {
        for (let c = colIndex; c < colIndex + colSpan; c++) {
          rows[r][c] = cell;
        }
      }
      positions.push({ cell, row: rowIndex, col: colIndex, rowSpan, colSpan });
      colIndex += colSpan;
    }
  }

  return { rows, positions };
}

export function gridCellAt(grid: TableGrid, row: number, col: number): HTMLTableCellElement | null {
  return grid.rows[row]?.[col] || null;
}

export function gridPositionOf(grid: TableGrid, cell: HTMLTableCellElement): GridPosition | null {
  return grid.positions.find(position => position.cell === cell) || null;
}

export function gridBounds(grid: TableGrid, cells: HTMLTableCellElement[]): { top: number; left: number; bottom: number; right: number } | null {
  const positions = cells
    .map(cell => gridPositionOf(grid, cell))
    .filter((position): position is GridPosition => Boolean(position));
  if (positions.length === 0) return null;

  const top = Math.min(...positions.map(p => p.row));
  const left = Math.min(...positions.map(p => p.col));
  const bottom = Math.max(...positions.map(p => p.row + p.rowSpan - 1));
  const right = Math.max(...positions.map(p => p.col + p.colSpan - 1));
  return { top, left, bottom, right };
}

export function rectangularCells(grid: TableGrid, bounds: { top: number; left: number; bottom: number; right: number }): HTMLTableCellElement[] {
  const cells: HTMLTableCellElement[] = [];
  for (let row = bounds.top; row <= bounds.bottom; row++) {
    for (let col = bounds.left; col <= bounds.right; col++) {
      const cell = gridCellAt(grid, row, col);
      if (cell && !cells.includes(cell)) cells.push(cell);
    }
  }
  return cells;
}
