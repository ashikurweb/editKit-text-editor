import type { EditKitEditor } from '@editkit/core';

const HTML_ATTR = 'data-html';

function buildFrame(root: HTMLElement, html: string): HTMLIFrameElement {
  let iframe = root.querySelector('iframe') as HTMLIFrameElement | null;
  if (!iframe) {
    iframe = document.createElement('iframe');
    root.appendChild(iframe);
  }
  iframe.setAttribute('data-editkit-transient', '');
  iframe.setAttribute('sandbox', '');
  iframe.setAttribute('title', 'Embedded HTML');
  iframe.setAttribute('loading', 'lazy');
  iframe.removeAttribute('src');
  iframe.srcdoc = html;
  return iframe;
}

export function createHtmlBlock(editor: EditKitEditor, html: string): HTMLElement {
  const root = document.createElement('div');
  root.className = 'editkit-html-block';
  root.setAttribute('data-editkit-block', 'html');
  const safe = editor.sanitize(html);
  root.setAttribute(HTML_ATTR, safe);
  buildFrame(root, safe);
  return root;
}

export function hydrateHtmlBlocks(editor: EditKitEditor): void {
  for (const element of Array.from(editor.contentEl.querySelectorAll('.editkit-html-block'))) {
    const root = element as HTMLElement;
    const raw = root.getAttribute(HTML_ATTR) || '';
    const safe = editor.sanitize(raw);
    if (safe !== raw) root.setAttribute(HTML_ATTR, safe);
    buildFrame(root, safe);
  }
}
