import type { EditKitEditor } from '@editkit/core';

export interface ChartDataset {
  type: 'bar' | 'line' | 'pie';
  labels: string[];
  values: number[];
  colors?: string[];
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const DATASET_ATTR = 'data-chart-data';

function svgElement(tag: string, attrs: Record<string, string> = {}): SVGElement {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  return element;
}

export function readChartDataset(figure: HTMLElement): ChartDataset | null {
  try {
    const raw = figure.getAttribute(DATASET_ATTR);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChartDataset;
    if (!['bar', 'line', 'pie'].includes(parsed.type) || !Array.isArray(parsed.labels) || !Array.isArray(parsed.values)) return null;
    if (parsed.labels.length !== parsed.values.length) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function renderChart(figure: HTMLElement): void {
  const dataset = readChartDataset(figure);
  if (!dataset) return;
  const plot = figure.querySelector('.editkit-chart-plot') as HTMLElement | null;
  if (!plot) return;
  plot.textContent = '';

  const width = 360;
  const height = 200;
  const padding = 24;
  const max = Math.max(1, ...dataset.values.map(value => Math.abs(value)));
  const view = svgElement('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${dataset.type} chart` });

  if (dataset.type === 'bar') {
    const step = (width - padding * 2) / Math.max(1, dataset.labels.length);
    dataset.values.forEach((value, index) => {
      const barHeight = (Math.abs(value) / max) * (height - padding * 2);
      const rect = svgElement('rect', {
        x: String(padding + index * step + step * 0.15),
        y: String(height - padding - barHeight),
        width: String(step * 0.7),
        height: String(barHeight),
        rx: '4',
        fill: dataset.colors?.[index] || 'currentColor',
      });
      view.appendChild(rect);
      const label = svgElement('text', {
        x: String(padding + index * step + step * 0.5),
        y: String(height - 6),
        'text-anchor': 'middle',
        'font-size': '10',
      });
      label.textContent = dataset.labels[index];
      view.appendChild(label);
    });
  } else if (dataset.type === 'line') {
    const step = (width - padding * 2) / Math.max(1, dataset.labels.length - 1 || 1);
    const points = dataset.values.map((value, index) => `${padding + index * step},${height - padding - (value / max) * (height - padding * 2)}`).join(' ');
    view.appendChild(svgElement('polyline', { points, fill: 'none', stroke: 'currentColor', 'stroke-width': '2' }));
    dataset.values.forEach((value, index) => {
      const circle = svgElement('circle', { cx: String(padding + index * step), cy: String(height - padding - (value / max) * (height - padding * 2)), r: '3', fill: 'currentColor' });
      view.appendChild(circle);
    });
  } else {
    const total = dataset.values.reduce((sum, value) => sum + Math.abs(value), 0) || 1;
    let offset = 0;
    const radius = 70;
    const circumference = 2 * Math.PI * radius;
    dataset.values.forEach((value, index) => {
      const length = (Math.abs(value) / total) * circumference;
      const circle = svgElement('circle', {
        cx: String(width / 2), cy: String(height / 2), r: String(radius),
        fill: 'none', stroke: dataset.colors?.[index] || 'currentColor',
        'stroke-width': '28',
        'stroke-dasharray': `${length} ${circumference - length}`,
        'stroke-dashoffset': String(-offset),
      });
      view.appendChild(circle);
      offset += length;
    });
  }

  plot.appendChild(view);
}

function buildDatasetEditor(editor: EditKitEditor, figure: HTMLElement): HTMLElement {
  const editorWrap = document.createElement('div');
  editorWrap.className = 'editkit-chart-editor';
  editorWrap.setAttribute('data-editkit-transient', '');
  editorWrap.setAttribute('contenteditable', 'false');

  const typeSelect = document.createElement('select');
  typeSelect.setAttribute('aria-label', 'Chart type');
  for (const type of ['bar', 'line', 'pie']) {
    const option = document.createElement('option');
    option.value = type;
    option.textContent = type;
    typeSelect.appendChild(option);
  }
  const initial = readChartDataset(figure);
  typeSelect.value = initial?.type || 'bar';
  typeSelect.addEventListener('change', () => {
    const dataset = readChartDataset(figure) || { type: 'bar', labels: [], values: [] };
    editor.transact(() => {
      figure.setAttribute(DATASET_ATTR, JSON.stringify({ ...dataset, type: typeSelect.value }));
      renderChart(figure);
    });
  });
  editorWrap.appendChild(typeSelect);

  const rows = document.createElement('div');
  rows.className = 'editkit-chart-editor-rows';
  const dataset = initial || { type: 'bar', labels: ['A', 'B'], values: [1, 2] };
  dataset.labels.forEach((label, index) => {
    const row = document.createElement('div');
    row.className = 'editkit-chart-editor-row';
    const labelInput = document.createElement('input');
    labelInput.value = label;
    labelInput.setAttribute('aria-label', `Label ${index + 1}`);
    const valueInput = document.createElement('input');
    valueInput.type = 'number';
    valueInput.value = String(dataset.values[index]);
    valueInput.setAttribute('aria-label', `Value ${index + 1}`);
    const commit = () => {
      const current = readChartDataset(figure) || { type: 'bar', labels: [], values: [], colors: [] };
      editor.transact(() => {
        figure.setAttribute(DATASET_ATTR, JSON.stringify({
          ...current,
          labels: Array.from(rows.querySelectorAll('input[aria-label^="Label"]')).map(input => (input as HTMLInputElement).value),
          values: Array.from(rows.querySelectorAll('input[type="number"]')).map(input => Number((input as HTMLInputElement).value) || 0),
        }));
        renderChart(figure);
      });
    };
    labelInput.addEventListener('change', commit);
    valueInput.addEventListener('change', commit);
    row.appendChild(labelInput);
    row.appendChild(valueInput);
    rows.appendChild(row);
  });
  editorWrap.appendChild(rows);
  return editorWrap;
}

export function createChartBlock(editor: EditKitEditor, dataset: ChartDataset = { type: 'bar', labels: ['Q1', 'Q2', 'Q3', 'Q4'], values: [12, 19, 8, 15] }): HTMLElement {
  const figure = document.createElement('figure');
  figure.className = 'editkit-chart-block';
  figure.setAttribute('data-editkit-chart', dataset.type);
  figure.setAttribute('data-chart-data', JSON.stringify(dataset));
  figure.setAttribute('role', 'img');

  const title = document.createElement('figcaption');
  title.className = 'editkit-chart-title';
  title.textContent = dataset.type.toUpperCase() + ' chart';

  const plot = document.createElement('div');
  plot.className = 'editkit-chart-plot';
  figure.appendChild(title);
  figure.appendChild(plot);
  figure.appendChild(buildDatasetEditor(editor, figure));
  renderChart(figure);
  return figure;
}

export function hydrateCharts(editor: EditKitEditor): void {
  for (const element of Array.from(editor.contentEl.querySelectorAll('.editkit-chart-block'))) {
    const figure = element as HTMLElement;
    if (!figure.querySelector('.editkit-chart-plot')) continue;
    if (readChartDataset(figure)) renderChart(figure);
    if (!figure.querySelector('.editkit-chart-editor')) figure.appendChild(buildDatasetEditor(editor, figure));
  }
}
