import type { EditKitEditor } from '@editkit/core';

const LANGUAGES = ['text', 'ts', 'js', 'python', 'html', 'css', 'json', 'bash', 'sql'];

type Highlighter = (pre: HTMLElement) => void;

let highlighter: Highlighter | null = null;
let loadFailed = false;
const highlighted = new WeakSet<HTMLElement>();

async function getHighlighter(): Promise<Highlighter | null> {
  if (loadFailed) return null;
  if (highlighter) return highlighter;
  try {
    const chunk = './lazy-highlight.js';
    const module = await import(chunk);
    highlighter = typeof module.highlightCode === 'function' ? module.highlightCode : null;
  } catch {
    loadFailed = true;
  }
  return highlighter;
}

function ensureCodeElement(pre: HTMLElement): HTMLElement {
  let code = pre.querySelector(':scope > code') as HTMLElement | null;
  if (!code) {
    code = document.createElement('code');
    const tools = pre.querySelector(':scope > .editkit-code-tools');
    while (pre.firstChild) {
      if (pre.firstChild === tools) break;
      code.appendChild(pre.firstChild);
    }
    pre.appendChild(code);
  }
  return code;
}

function ensureTools(editor: EditKitEditor, pre: HTMLElement, code: HTMLElement): void {
  if (pre.querySelector(':scope > .editkit-code-tools')) return;

  const tools = document.createElement('div');
  tools.className = 'editkit-code-tools';
  tools.setAttribute('data-editkit-transient', '');
  tools.setAttribute('contenteditable', 'false');

  const select = document.createElement('select');
  select.className = 'editkit-code-language';
  select.setAttribute('aria-label', 'Code language');
  for (const language of LANGUAGES) {
    const option = document.createElement('option');
    option.value = language;
    option.textContent = language;
    select.appendChild(option);
  }
  select.value = pre.getAttribute('data-language') || 'text';
  select.addEventListener('change', () => {
    editor.transact(() => {
      pre.setAttribute('data-language', select.value);
      if (pre.getAttribute('data-language') === 'text') pre.removeAttribute('data-language');
    });
    void applyHighlight(pre);
  });

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'editkit-code-copy';
  copy.textContent = 'Copy';
  copy.setAttribute('aria-label', 'Copy code');
  copy.addEventListener('click', () => {
    const text = code.textContent || '';
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(text);
    copy.textContent = 'Copied';
    setTimeout(() => {
      copy.textContent = 'Copy';
    }, 1200);
  });

  tools.appendChild(select);
  tools.appendChild(copy);
  pre.insertBefore(tools, code);
}

async function applyHighlight(pre: HTMLElement): Promise<void> {
  const highlight = await getHighlighter();
  if (highlight && pre.isConnected) highlight(pre);
}

export function hydrateCodeBlocks(editor: EditKitEditor): void {
  for (const element of Array.from(editor.contentEl.querySelectorAll('pre'))) {
    const pre = element as HTMLElement;
    const code = ensureCodeElement(pre);
    ensureTools(editor, pre, code);
    if (!highlighted.has(pre)) {
      highlighted.add(pre);
      void applyHighlight(pre);
    }
  }
}
