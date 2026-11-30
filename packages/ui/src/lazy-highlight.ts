const KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'class',
  'import', 'export', 'from', 'default', 'new', 'await', 'async', 'try', 'catch',
  'throw', 'typeof', 'interface', 'type', 'public', 'private', 'readonly', 'def',
  'print', 'None', 'True', 'False', 'null', 'undefined', 'this', 'super',
]);

const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b[A-Za-z_$][\w$]*\b|\b\d+(?:\.\d+)?\b)/g;

function tokenClass(token: string): string {
  if (token.startsWith('//') || token.startsWith('/*') || token.startsWith('#')) return 'editkit-tok-comment';
  if (/^["'`]/.test(token)) return 'editkit-tok-string';
  if (KEYWORDS.has(token)) return 'editkit-tok-keyword';
  if (/^\d/.test(token)) return 'editkit-tok-number';
  return '';
}

export function highlightCode(pre: HTMLElement): void {
  const code = pre.querySelector('code') as HTMLElement | null;
  if (!code) return;

  code.querySelectorAll('[data-editkit-highlight]').forEach(element => {
    element.replaceWith(element.textContent || '');
  });

  const text = code.textContent || '';
  code.textContent = '';
  let lastIndex = 0;
  TOKEN.lastIndex = 0;

  for (const match of text.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) code.appendChild(document.createTextNode(text.slice(lastIndex, index)));
    const token = match[0];
    const className = tokenClass(token);
    if (className) {
      const span = document.createElement('span');
      span.className = className;
      span.setAttribute('data-editkit-highlight', '');
      span.textContent = token;
      code.appendChild(span);
    } else {
      code.appendChild(document.createTextNode(token));
    }
    lastIndex = index + token.length;
  }
  if (lastIndex < text.length) code.appendChild(document.createTextNode(text.slice(lastIndex)));
}

export function clearCodeHighlight(pre: HTMLElement): void {
  const code = pre.querySelector('code') as HTMLElement | null;
  if (!code) return;
  code.querySelectorAll('[data-editkit-highlight]').forEach(element => {
    element.replaceWith(element.textContent || '');
  });
}
