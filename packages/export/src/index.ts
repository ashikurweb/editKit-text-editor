export interface ExportOptions {
  window?: Window;
  sanitize?: (html: string) => string;
  inlineStyles?: boolean;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
}

type AnyNode = Node & { childNodes: NodeListOf<ChildNode> };

function resolveWindow(options: ExportOptions = {}): Window {
  const candidate = options.window || (globalThis as { window?: Window }).window;
  if (!candidate) throw new Error('[editkit/export] A DOM window is required');
  return candidate;
}

function parse(html: string, options: ExportOptions = {}): HTMLElement {
  const win = resolveWindow(options);
  const safe = options.sanitize ? options.sanitize(html) : html;
  const container = win.document.createElement('div');
  container.innerHTML = safe;
  return container;
}

function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_{}[\]()#+\-.!>])/g, '\\$1');
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[char] || char);
}

function inlineToMarkdown(node: Node): string {
  if (node.nodeType === 3) return escapeMarkdown(node.textContent || '');
  if (node.nodeType !== 1) return '';
  const el = node as HTMLElement;
  const children = Array.from(el.childNodes).map(inlineToMarkdown).join('');
  switch (el.tagName) {
    case 'STRONG': case 'B': return `**${children}**`;
    case 'EM': case 'I': return `*${children}*`;
    case 'S': case 'DEL': case 'STRIKE': return `~~${children}~~`;
    case 'CODE': return `\`${children}\``;
    case 'A': return `[${children}](${el.getAttribute('href') || ''})`;
    case 'IMG': return `![${el.getAttribute('alt') || ''}](${el.getAttribute('src') || ''})`;
    case 'BR': return '\n';
    default: return children;
  }
}

function tableToMarkdown(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll('tr')).map(row => Array.from(row.querySelectorAll('th,td')).map(cell => (cell.textContent || '').trim().replace(/\|/g, '\\|')));
  if (!rows.length) return '';
  const header = rows[0];
  const divider = header.map(() => '---');
  const body = rows.slice(1);
  return [header, divider, ...body].map(row => `| ${row.join(' | ')} |`).join('\n') + '\n\n';
}

function blockToMarkdown(node: Node): string {
  if (node.nodeType === 3) {
    const text = node.textContent || '';
    return text.trim() ? `${text.trim()}\n\n` : '';
  }
  if (node.nodeType !== 1) return '';
  const el = node as HTMLElement;
  const children = Array.from(el.childNodes).map(blockToMarkdown).join('').trimEnd();
  switch (el.tagName) {
    case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6':
      return `${'#'.repeat(Number(el.tagName[1]))} ${children}\n\n`;
    case 'P': return `${inlineToMarkdown(el)}\n\n`;
    case 'UL': case 'OL': {
      const ordered = el.tagName === 'OL';
      return Array.from(el.children).map((item, index) => {
        const task = item.classList.contains('editkit-task-item');
        const marker = task ? (item.classList.contains('editkit-task-done') ? '- [x] ' : '- [ ] ') : ordered ? `${index + 1}. ` : '- ';
        return marker + inlineToMarkdown(item);
      }).join('\n') + '\n\n';
    }
    case 'BLOCKQUOTE': return children.split('\n').map(line => `> ${line}`).join('\n') + '\n\n';
    case 'PRE': {
      const code = el.querySelector('code') || el;
      const language = el.getAttribute('data-language') || '';
      return `\`\`\`${language}\n${code.textContent || ''}\n\`\`\`\n\n`;
    }
    case 'HR': return '---\n\n';
    case 'TABLE': return tableToMarkdown(el as HTMLTableElement);
    case 'FIGURE': case 'DIV': {
      if (el.classList.contains('editkit-image-figure')) {
        const image = el.querySelector('img');
        const caption = el.querySelector('figcaption');
        return `![${caption?.textContent || image?.getAttribute('alt') || ''}](${image?.getAttribute('src') || ''})\n\n`;
      }
      if (el.classList.contains('editkit-panel') || el.hasAttribute('data-editkit-block')) {
        return `\`\`\`html\n${optionsFallback(el)}\n\`\`\`\n\n`;
      }
      return children + (children ? '\n\n' : '');
    }
    default: return children + (children ? '\n\n' : '');
  }
}

function optionsFallback(el: HTMLElement): string {
  return el.outerHTML;
}

export function toMarkdown(html: string, options: ExportOptions = {}): string {
  const root = parse(html, options);
  return Array.from(root.childNodes).map(blockToMarkdown).join('').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

function inlineMarkdown(text: string): string {
  let value = escapeHtml(text);
  value = value.replace(/`([^`]+)`/g, '<code>$1</code>');
  value = value.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  value = value.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  value = value.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  value = value.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label, href) => `<a href="${escapeHtml(href)}">${label}</a>`);
  value = value.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, src) => `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">`);
  return value;
}

export function fromMarkdown(markdown: string, options: ExportOptions = {}): string {
  const lines = markdown.replace(/\r/g, '').split('\n');
  const output: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let inCode = false;
  let codeLanguage = '';

  const closeList = () => {
    if (listType) {
      output.push(`</${listType}>`);
      listType = null;
    }
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (line.startsWith('```')) {
      if (inCode) {
        output.push('</code></pre>');
        inCode = false;
      } else {
        closeList();
        codeLanguage = line.slice(3).trim();
        output.push(`<pre${codeLanguage ? ` data-language="${escapeHtml(codeLanguage)}"` : ''}><code>`);
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      output.push(escapeHtml(line));
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      closeList();
      output.push(`<h${heading[1].length}>${inlineMarkdown(heading[2])}</h${heading[1].length}>`);
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      closeList();
      output.push('<hr>');
      continue;
    }
    const task = /^-\s+\[([ xX])\]\s+(.*)$/.exec(line);
    const bullet = /^-\s+(.*)$/.exec(line);
    const ordered = /^\d+\.\s+(.*)$/.exec(line);
    if (task || bullet || ordered) {
      const wanted = task || bullet ? 'ul' : 'ol';
      if (listType !== wanted) {
        closeList();
        output.push(`<${wanted}>`);
        listType = wanted;
      }
      const content = task ? task[2] : (bullet || ordered)![1];
      const className = task ? ` class="editkit-task-item${task[1] === ' ' ? '' : ' editkit-task-done'}"` : '';
      output.push(`<li${className}>${inlineMarkdown(content)}</li>`);
      continue;
    }
    if (line.startsWith('> ')) {
      closeList();
      output.push(`<blockquote><p>${inlineMarkdown(line.slice(2))}</p></blockquote>`);
      continue;
    }
    if (line.trim().startsWith('|')) {
      closeList();
      const rows = lines.slice(index).filter(row => row.trim().startsWith('|'));
      const cells = rows.map(row => row.split('|').slice(1, -1).map(cell => cell.trim()).filter(cell => !/^---+$/.test(cell)));
      output.push('<table><thead><tr>' + cells[0].map(cell => `<th>${inlineMarkdown(cell)}</th>`).join('') + '</tr></thead><tbody>' + cells.slice(1).map(row => `<tr>${row.map(cell => `<td>${inlineMarkdown(cell)}</td>`).join('')}</tr>`).join('') + '</tbody></table>');
      index += rows.length - 1;
      continue;
    }
    if (!line.trim()) {
      closeList();
      continue;
    }
    closeList();
    output.push(`<p>${inlineMarkdown(line)}</p>`);
  }
  closeList();
  const html = output.join('');
  return options.sanitize ? options.sanitize(html) : html;
}

function cleanNode(node: Element, inlineStyles: boolean): void {
  if (node.hasAttribute('data-editkit-transient') || node.classList.contains('editkit-block-controls')) {
    node.remove();
    return;
  }
  for (const attr of Array.from(node.attributes)) {
    if (attr.name.startsWith('data-editkit') || attr.name === 'contenteditable' || attr.name === 'spellcheck') node.removeAttribute(attr.name);
    if (attr.name === 'class' && (attr.value.includes('editkit-') || attr.value.includes('mso'))) node.removeAttribute('class');
    if (attr.name === 'style' && !inlineStyles) node.removeAttribute('style');
    if (/^mso-|^aws-/i.test(attr.name)) node.removeAttribute(attr.name);
  }
  for (const child of Array.from(node.children)) cleanNode(child, inlineStyles);
}

export function toCleanHtml(html: string, options: ExportOptions = {}): string {
  const root = parse(html, options);
  for (const child of Array.from(root.children)) cleanNode(child, Boolean(options.inlineStyles));
  return root.innerHTML;
}

export function toEmailHtml(html: string, options: ExportOptions = {}): string {
  const root = parse(html, options);
  for (const svg of Array.from(root.querySelectorAll('svg'))) svg.remove();
  for (const columns of Array.from(root.querySelectorAll('.editkit-columns-container'))) {
    const table = resolveWindow(options).document.createElement('table');
    table.setAttribute('style', 'width:100%;max-width:600px');
    const row = table.insertRow();
    for (const column of Array.from(columns.querySelectorAll('.editkit-column-body'))) {
      const cell = row.insertCell();
      cell.innerHTML = column.innerHTML;
    }
    columns.replaceWith(table);
  }
  for (const button of Array.from(root.querySelectorAll('.editkit-button-block'))) {
    const table = resolveWindow(options).document.createElement('table');
    const row = table.insertRow();
    const cell = row.insertCell();
    cell.innerHTML = button.innerHTML;
    button.replaceWith(table);
  }
  for (const child of Array.from(root.children)) cleanNode(child, true);
  return `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif">${root.innerHTML}</div>`;
}

export function toPlainText(html: string, options: ExportOptions = {}): string {
  const root = parse(html, options);
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) return;
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    const own = Array.from(el.childNodes).filter(child => child.nodeType === 3).map(child => child.textContent || '').join('').trim();
    if (el.tagName === 'TABLE') {
      parts.push(Array.from(el.querySelectorAll('tr')).map(row => Array.from(row.querySelectorAll('th,td')).map(cell => (cell.textContent || '').trim()).join('\t')).join('\n'));
      return;
    }
    if (/^H[1-6]$/.test(el.tagName)) parts.push(`${'#'.repeat(Number(el.tagName[1]))} ${own}`);
    else if (el.tagName === 'LI') parts.push(`- ${own}`);
    else if (el.tagName === 'P' && own) parts.push(own);
    for (const child of Array.from(el.children)) walk(child);
  };
  for (const child of Array.from(root.childNodes)) walk(child);
  return parts.filter(Boolean).join('\n\n');
}

export function editorToJSON(editor: { getJSON(): unknown }): unknown {
  return editor.getJSON();
}

export function editorFromJSON(editor: { setJSON(doc: unknown): void }, doc: unknown): void {
  editor.setJSON(doc);
}

export function normalizeWordHtml(html: string, options: ExportOptions = {}): string {
  const root = parse(html, options);
  for (const element of Array.from(root.querySelectorAll('*'))) {
    const style = element.getAttribute('style') || '';
    if (/mso-/i.test(style)) {
      const cleaned = style.split(';').filter(part => !/mso-/i.test(part)).join(';');
      if (cleaned) element.setAttribute('style', cleaned);
      else element.removeAttribute('style');
    }
    const id = element.getAttribute('id') || '';
    if (id.startsWith('docs-internal-guid') || element.hasAttribute('data-docs-internal-guid')) {
      const parent = element.parentNode!;
      while (element.firstChild) parent.insertBefore(element.firstChild, element);
      element.remove();
    }
  }
  return root.innerHTML;
}

export async function exportDocx(html: string, options: ExportOptions & { filename?: string } = {}): Promise<ExportResult> {
  const specifier = 'docx';
  const docxModule = await import(specifier).catch(() => {
    throw new Error('[editkit/export] DOCX export requires the optional "docx" dependency');
  });
  const docx = docxModule as Record<string, any>;
  const children = toPlainText(html, options).split('\n').filter(Boolean).map(line => new docx.Paragraph(line));
  const doc = new docx.Document({ sections: [{ children }] });
  const blob = await docx.Packer.toBlob(doc);
  return { blob, filename: options.filename || 'editkit-document.docx' };
}

export function printPdf(html: string, options: ExportOptions = {}): void {
  const win = resolveWindow(options).open('', '_blank');
  if (!win) throw new Error('[editkit/export] Pop-up blocked; allow pop-ups to print');
  win.document.body.innerHTML = options.sanitize ? options.sanitize(html) : html;
  win.focus();
  win.print();
}

export async function exportPdfViaAdapter(
  html: string,
  adapter: (safeHtml: string) => Promise<Blob>,
  options: ExportOptions & { filename?: string } = {},
): Promise<ExportResult> {
  const safe = options.sanitize ? options.sanitize(html) : html;
  return { blob: await adapter(safe), filename: options.filename || 'editkit-document.pdf' };
}
