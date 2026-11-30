import type { EditKitEditor } from '@editkit/core';
import { setRuntimeEditable } from './ContentHydration';

function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}

function headingList(editor: EditKitEditor): HTMLElement[] {
  return Array.from(editor.contentEl.querySelectorAll('h1,h2,h3,h4,h5,h6')) as HTMLElement[];
}

export function refreshToc(editor: EditKitEditor): void {
  const headings = headingList(editor);
  const used = new Map<string, number>();

  for (const heading of headings) {
    const base = slugify(heading.textContent || '');
    const count = used.get(base) || 0;
    used.set(base, count + 1);
    heading.id = count === 0 ? base : `${base}-${count}`;
  }

  for (const nav of Array.from(editor.contentEl.querySelectorAll('.editkit-toc'))) {
    renderTocLinks(nav, headings);
  }
}

function renderTocLinks(nav: Element, headings: HTMLElement[]): void {
  const list = nav.querySelector('.editkit-toc-list');
  if (!list) return;
  list.textContent = '';
  for (const heading of headings) {
    const item = document.createElement('div');
    item.className = `editkit-toc-item editkit-toc-item--${heading.tagName.toLowerCase()}`;
    const link = document.createElement('a');
    link.href = `#${heading.id}`;
    link.textContent = heading.textContent || '';
    link.addEventListener('click', event => {
      event.preventDefault();
      const target = document.getElementById(heading.id);
      if (!target) return;
      target.scrollIntoView?.({ block: 'center' });
      const range = document.createRange();
      range.selectNodeContents(target);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    });
    item.appendChild(link);
    list.appendChild(item);
  }
}

export function createTocBlock(editor: EditKitEditor): HTMLElement {
  refreshToc(editor);
  const nav = document.createElement('nav');
  nav.className = 'editkit-toc';
  nav.setAttribute('aria-label', 'Table of contents');

  const title = document.createElement('div');
  title.className = 'editkit-toc-title';
  title.textContent = 'Table of contents';

  const refresh = document.createElement('button');
  refresh.type = 'button';
  refresh.className = 'editkit-toc-refresh';
  refresh.textContent = 'Refresh';
  refresh.setAttribute('data-editkit-transient', '');
  refresh.setAttribute('contenteditable', 'false');
  refresh.addEventListener('click', () => refreshToc(editor));

  const list = document.createElement('div');
  list.className = 'editkit-toc-list';

  nav.appendChild(title);
  nav.appendChild(refresh);
  nav.appendChild(list);
  renderTocLinks(nav, headingList(editor));
  return nav;
}

export function createDetailsBlock(): HTMLElement {
  const details = document.createElement('details');
  details.className = 'editkit-collapsible';
  details.setAttribute('data-editkit-block', 'collapsible');

  const summary = document.createElement('summary');
  summary.className = 'editkit-collapsible-summary';
  summary.textContent = 'Click to expand';
  setRuntimeEditable(summary, true);

  const body = document.createElement('div');
  body.className = 'editkit-collapsible-body';
  setRuntimeEditable(body, true);
  const paragraph = document.createElement('p');
  paragraph.appendChild(document.createElement('br'));
  body.appendChild(paragraph);

  details.appendChild(summary);
  details.appendChild(body);
  return details;
}
