import type { EditKitEditor } from '@editkit/core';
import { markTransient, setRuntimeEditable } from './ContentHydration';
import { icons } from './icons';

export interface SlashMenuItem {
  id: string;
  label: string;
  category: string;
  keywords?: string[];
  icon?: string;
  run: () => void;
}

interface InternalItem extends SlashMenuItem {
  trustedIcon: boolean;
}

interface SlashTrigger {
  node: Text;
  start: number;
  end: number;
}

function matchesQuery(item: SlashMenuItem, query: string): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  if (item.label.toLowerCase().includes(needle)) return true;
  if (item.category.toLowerCase().includes(needle)) return true;
  return (item.keywords || []).some(keyword =>
    typeof keyword === 'string' && keyword.toLowerCase().includes(needle)
  );
}

export class SlashMenu {
  private readonly editor: EditKitEditor;
  private readonly menuEl: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly keydownHandler: (e: KeyboardEvent) => void;
  private readonly mousedownHandler: (e: MouseEvent) => void;

  private builtInItems: InternalItem[] = [];
  private filteredItems: InternalItem[] = [];
  private optionEls: HTMLElement[] = [];
  private trigger: SlashTrigger | null = null;
  private activeIndex: number = 0;
  private isOpen: boolean = false;
  private isDestroyed: boolean = false;

  constructor(editor: EditKitEditor) {
    this.editor = editor;

    this.menuEl = document.createElement('div');
    this.menuEl.classList.add('editkit-slash-menu');
    this.menuEl.setAttribute('role', 'listbox');
    this.menuEl.setAttribute('aria-orientation', 'vertical');
    this.menuEl.setAttribute('aria-label', 'Slash commands');
    this.menuEl.style.position = 'fixed';
    markTransient(this.menuEl);

    this.listEl = document.createElement('div');
    this.listEl.classList.add('editkit-sm-list');
    this.menuEl.appendChild(this.listEl);

    this.builtInItems = this.createBuiltInItems();

    this.keydownHandler = (e: KeyboardEvent) => {
      if (this.isDestroyed || !this.isOpen) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        this.moveActive(e.key === 'ArrowDown' ? 1 : -1);
        return;
      }

      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const item = this.filteredItems[this.activeIndex];
        if (!item) return;
        e.preventDefault();
        e.stopPropagation();
        this.choose(item);
      }
    };

    this.mousedownHandler = (e: MouseEvent) => {
      if (this.isOpen && !this.menuEl.contains(e.target as Node)) {
        this.close();
      }
    };
  }

  handleInput(): void {
    if (this.isDestroyed) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) {
      this.close();
      return;
    }

    const node = selection.anchorNode;
    if (!node || node.nodeType !== Node.TEXT_NODE || !this.editor.contentEl.contains(node)) {
      this.close();
      return;
    }

    const offset = Math.min(selection.anchorOffset, node.textContent?.length ?? 0);
    const before = (node.textContent || '').slice(0, offset);
    const match = /(^|\s)\/([^\s/]*)$/.exec(before);

    if (!match) {
      this.close();
      return;
    }
    const triggerStart = offset - match[0].length + match[1].length;
    if (match[1] === '' && !this.isBlockStart(node, triggerStart)) {
      this.close();
      return;
    }

    this.trigger = {
      node: node as Text,
      start: triggerStart,
      end: offset,
    };

    const query = match[2];
    const items = [...this.builtInItems, ...this.getExtensionItems()];
    this.filteredItems = items.filter(item => matchesQuery(item, query));
    this.activeIndex = 0;

    if (this.filteredItems.length === 0) {
      this.renderEmpty();
    } else {
      this.render();
    }

    this.open();
  }

  close(): void {
    if (!this.isOpen) {
      this.trigger = null;
      return;
    }

    this.isOpen = false;
    document.removeEventListener('keydown', this.keydownHandler, true);
    document.removeEventListener('mousedown', this.mousedownHandler, true);
    this.menuEl.remove();
    this.trigger = null;
    this.filteredItems = [];
    this.optionEls = [];
  }

  destroy(): void {
    if (this.isDestroyed) return;
    this.close();
    this.isDestroyed = true;
    this.builtInItems = [];
  }

  private open(): void {
    if (this.isOpen) return;
    const theme = this.editor.root.getAttribute('data-editkit-theme')
      || this.editor.getTheme()
      || 'dark';
    this.menuEl.setAttribute('data-editkit-theme', theme);
    this.menuEl.setAttribute('data-editkit', '');
    document.body.appendChild(this.menuEl);
    this.isOpen = true;
    document.addEventListener('keydown', this.keydownHandler, true);
    document.addEventListener('mousedown', this.mousedownHandler, true);
    this.position();
  }

  private isBlockStart(node: Node, offset: number): boolean {
    let block: Node | null = node;
    while (block && block !== this.editor.contentEl) {
      if (
        block.nodeType === Node.ELEMENT_NODE &&
        /^(P|H[1-6]|LI|TD|TH|BLOCKQUOTE|PRE|DIV|FIGURE|DD|DT)$/.test((block as HTMLElement).tagName)
      ) {
        break;
      }
      block = block.parentNode;
    }

    if (!block || block === this.editor.contentEl) {
      let sibling: Node | null = node.previousSibling;
      while (sibling) {
        if ((sibling.textContent || '').length > 0) return false;
        sibling = sibling.previousSibling;
      }
      return true;
    }

    const range = document.createRange();
    range.selectNodeContents(block);
    try {
      range.setEnd(node, offset);
    } catch {
      return false;
    }
    return (range.toString() || '').length === 0;
  }

  private getExtensionItems(): InternalItem[] {
    const manager = this.editor.extensionManager as unknown as {
      getAllSlashCommands?: () => unknown;
    };
    const source = typeof manager.getAllSlashCommands === 'function'
      ? manager.getAllSlashCommands()
      : undefined;

    if (!Array.isArray(source)) return [];

    const result: InternalItem[] = [];
    for (const entry of source) {
      if (!entry || typeof entry !== 'object') continue;
      const candidate = entry as Partial<SlashMenuItem>;
      if (
        typeof candidate.id !== 'string' ||
        typeof candidate.label !== 'string' ||
        typeof candidate.category !== 'string' ||
        typeof candidate.run !== 'function'
      ) {
        continue;
      }
      result.push({
        id: candidate.id,
        label: candidate.label,
        category: candidate.category,
        keywords: Array.isArray(candidate.keywords)
          ? candidate.keywords.filter((keyword): keyword is string => typeof keyword === 'string')
          : undefined,
        icon: typeof candidate.icon === 'string' ? candidate.icon : undefined,
        run: candidate.run,
        trustedIcon: false,
      });
    }
    return result;
  }

  private render(): void {
    this.listEl.replaceChildren();
    this.optionEls = [];
    let currentCategory: string | null = null;

    this.filteredItems.forEach((item, index) => {
      if (item.category !== currentCategory) {
        currentCategory = item.category;
        const header = document.createElement('div');
        header.classList.add('editkit-sm-category');
        header.textContent = currentCategory;
        this.listEl.appendChild(header);
      }

      const option = document.createElement('button');
      option.type = 'button';
      option.classList.add('editkit-sm-item');
      option.id = `editkit-sm-option-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', index === this.activeIndex ? 'true' : 'false');
      if (index === this.activeIndex) option.classList.add('editkit-sm-item--active');

      const iconEl = document.createElement('span');
      iconEl.classList.add('editkit-sm-item-icon');
      if (item.icon) {
        if (item.trustedIcon) {
          iconEl.innerHTML = item.icon;
        } else {
          iconEl.textContent = item.icon;
        }
      }

      const labelEl = document.createElement('span');
      labelEl.classList.add('editkit-sm-item-label');
      labelEl.textContent = item.label;

      option.append(iconEl, labelEl);
      option.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      option.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.choose(item);
      });

      this.listEl.appendChild(option);
      this.optionEls.push(option);
    });
  }

  private renderEmpty(): void {
    this.listEl.replaceChildren();
    this.optionEls = [];
    const empty = document.createElement('div');
    empty.classList.add('editkit-sm-empty');
    empty.textContent = 'No matching commands';
    this.listEl.appendChild(empty);
  }

  private position(): void {
    if (!this.trigger) return;

    const range = document.createRange();
    range.setStart(this.trigger.node, this.trigger.end);
    range.collapse(true);
    const rect = range.getBoundingClientRect();

    const width = this.menuEl.offsetWidth || 260;
    const height = this.menuEl.offsetHeight || 320;
    const margin = 8;

    let left = rect.left || 0;
    let top = (rect.bottom || 0) + 6;

    if (left + width > window.innerWidth - margin) {
      left = window.innerWidth - width - margin;
    }
    if (left < margin) left = margin;

    if (top + height > window.innerHeight - margin) {
      const above = (rect.top || 0) - height - 6;
      top = above >= margin ? above : Math.max(margin, window.innerHeight - height - margin);
    }

    this.menuEl.style.left = `${left}px`;
    this.menuEl.style.top = `${top}px`;
  }

  private moveActive(delta: number): void {
    if (this.filteredItems.length === 0) return;
    const total = this.filteredItems.length;
    this.activeIndex = (this.activeIndex + delta + total) % total;

    this.optionEls.forEach((option, index) => {
      const active = index === this.activeIndex;
      option.setAttribute('aria-selected', active ? 'true' : 'false');
      option.classList.toggle('editkit-sm-item--active', active);
    });
  }

  private choose(item: InternalItem): void {
    const trigger = this.trigger;
    this.close();
    if (this.isDestroyed || !trigger) return;

    this.editor.transact(() => {
      this.removeTrigger(trigger);
      item.run();
    });
  }

  private removeTrigger(trigger: SlashTrigger): void {
    const { node, start, end } = trigger;
    const length = node.textContent?.length ?? 0;
    if (!node.isConnected || start < 0 || end > length || start >= end) return;

    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    range.deleteContents();

    const caret = document.createRange();
    caret.setStart(node, Math.min(start, node.textContent?.length ?? 0));
    caret.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(caret);
  }

  private createBuiltInItems(): InternalItem[] {
    const wrapped = (run: () => void) => () => this.editor.transact(run);

    return [
      this.buildItem('heading-1', 'Heading 1', 'Text', icons.heading1, ['h1', 'title'], wrapped(() => this.editor.commands.heading(1))),
      this.buildItem('heading-2', 'Heading 2', 'Text', icons.heading2, ['h2', 'subtitle'], wrapped(() => this.editor.commands.heading(2))),
      this.buildItem('heading-3', 'Heading 3', 'Text', icons.heading3, ['h3'], wrapped(() => this.editor.commands.heading(3))),
      this.buildItem('paragraph', 'Paragraph', 'Text', icons.paragraph, ['p', 'body', 'text'], wrapped(() => this.editor.commands.paragraph())),
      this.buildItem('quote', 'Quote', 'Text', icons.blockquote, ['blockquote', 'pullquote'], wrapped(() => this.editor.commands.blockquote())),
      this.buildItem('code-block', 'Code block', 'Text', icons.codeBlock, ['code', 'pre', 'snippet'], wrapped(() => this.editor.commands.codeBlock())),
      this.buildItem('bullet-list', 'Bullet list', 'Lists', icons.bulletList, ['ul', 'unordered', 'bulleted'], wrapped(() => this.editor.commands.bulletList())),
      this.buildItem('numbered-list', 'Numbered list', 'Lists', icons.orderedList, ['ol', 'ordered', 'numbered'], wrapped(() => this.editor.commands.orderedList())),
      this.buildItem('task-list', 'Task list', 'Lists', icons.taskList, ['todo', 'checkbox', 'checklist'], wrapped(() => this.editor.commands.taskList())),
      this.buildItem('table', 'Table', 'Insert', icons.table, ['grid', 'rows', 'columns'], wrapped(() => this.editor.commands.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))),
      this.buildItem('image', 'Image', 'Insert', icons.image, ['picture', 'photo', 'figure'], wrapped(() => this.editor.insertBlockNode(this.createImageBlock()))),
      this.buildItem('divider', 'Divider', 'Insert', icons.horizontalRule, ['hr', 'rule', 'separator', 'line'], wrapped(() => this.editor.commands.horizontalRule())),
      this.buildItem('callout', 'Callout / Panel', 'Insert', icons.panelInfo, ['panel', 'info', 'note', 'alert'], wrapped(() => this.editor.commands.insertCallout('info'))),
      this.buildItem('columns', 'Columns', 'Insert', icons.columns, ['layout', 'grid', 'two column'], wrapped(() => this.editor.insertBlockNode(this.createColumnsBlock()))),
      this.buildItem('math', 'Math', 'Insert', icons.mathBlock, ['equation', 'latex', 'formula'], wrapped(() => this.editor.commands.insertMath({ latex: 'x^2', type: 'block' }))),
      this.buildItem('chart', 'Chart', 'Insert', icons.chart, ['graph', 'bars', 'data'], wrapped(() => this.editor.insertBlockNode(this.createChartBlock()))),
      this.buildItem('signature', 'Signature', 'Insert', icons.signature, ['sign', 'author', 'sign-off'], wrapped(() => this.editor.insertBlockNode(this.createSignatureBlock()))),
      this.buildItem('toc', 'Table of contents', 'Insert', icons.panelNote, ['toc', 'outline', 'index', 'headings'], wrapped(() => this.editor.insertBlockNode(this.createTocBlock()))),
    ];
  }

  private buildItem(
    id: string,
    label: string,
    category: string,
    icon: string,
    keywords: string[],
    run: () => void,
  ): InternalItem {
    return { id, label, category, icon, keywords, run, trustedIcon: true };
  }

  private createImageBlock(): HTMLElement {
    const figure = document.createElement('figure');
    figure.classList.add('editkit-image-figure');
    figure.setAttribute('data-editkit-block', 'image');

    const img = document.createElement('img');
    img.classList.add('editkit-image');
    img.alt = 'Image';

    const caption = document.createElement('figcaption');
    caption.classList.add('editkit-image-caption');
    caption.textContent = 'Image';

    figure.append(img, caption);
    return figure;
  }

  private createColumnsBlock(): HTMLElement {
    const container = document.createElement('div');
    container.classList.add('editkit-columns-container');
    container.setAttribute('data-editkit-block', 'columns');
    container.setAttribute('data-layout', '50-50');
    setRuntimeEditable(container, false);

    const row = document.createElement('div');
    row.classList.add('editkit-columns-row');

    for (let index = 1; index <= 2; index++) {
      const column = document.createElement('div');
      column.classList.add('editkit-column-item');
      column.setAttribute('data-col', String(index));

      const header = document.createElement('div');
      header.classList.add('editkit-column-header');
      markTransient(header);

      const label = document.createElement('span');
      label.classList.add('editkit-column-label');
      label.textContent = `COL ${index}`;

      const addButton = document.createElement('button');
      addButton.type = 'button';
      addButton.classList.add('editkit-column-add-btn');
      addButton.textContent = '+ block';

      header.append(label, addButton);

      const body = document.createElement('div');
      body.classList.add('editkit-column-body');
      setRuntimeEditable(body, true, false);

      const paragraph = document.createElement('p');
      paragraph.textContent = `Column ${index} content...`;
      body.appendChild(paragraph);

      column.append(header, body);
      row.appendChild(column);
    }

    container.appendChild(row);
    return container;
  }

  private createChartBlock(): HTMLElement {
    const chart = document.createElement('figure');
    chart.classList.add('editkit-chart-block');
    chart.setAttribute('data-editkit-chart', 'bar');
    chart.setAttribute('role', 'img');
    chart.setAttribute('aria-label', 'Bar chart: Q1 42, Q2 68, Q3 54, Q4 82');
    setRuntimeEditable(chart, false);

    const title = document.createElement('figcaption');
    title.classList.add('editkit-chart-title');
    title.textContent = 'Quarterly performance';

    const plot = document.createElement('div');
    plot.classList.add('editkit-chart-plot');

    const values = [
      { label: 'Q1', value: 42 },
      { label: 'Q2', value: 68 },
      { label: 'Q3', value: 54 },
      { label: 'Q4', value: 82 },
    ];

    for (const entry of values) {
      const column = document.createElement('div');
      column.classList.add('editkit-chart-column');

      const value = document.createElement('span');
      value.classList.add('editkit-chart-value');
      value.textContent = String(entry.value);

      const track = document.createElement('span');
      track.classList.add('editkit-chart-track');
      const bar = document.createElement('span');
      bar.classList.add('editkit-chart-bar');
      bar.style.height = `${entry.value}%`;
      track.appendChild(bar);

      const label = document.createElement('span');
      label.classList.add('editkit-chart-label');
      label.textContent = entry.label;

      column.append(value, track, label);
      plot.appendChild(column);
    }

    chart.append(title, plot);
    return chart;
  }

  private createSignatureBlock(): HTMLElement {
    const card = document.createElement('div');
    card.classList.add('editkit-signature-card');
    setRuntimeEditable(card, false);

    const draw = document.createElement('div');
    draw.classList.add('editkit-signature-draw');

    const symbol = document.createElement('span');
    symbol.classList.add('editkit-signature-symbol');
    symbol.textContent = '✎';

    const placeholder = document.createElement('span');
    placeholder.classList.add('editkit-signature-placeholder');
    placeholder.textContent = 'Sign here';

    draw.append(symbol, document.createTextNode(' '), placeholder);

    const line = document.createElement('div');
    line.classList.add('editkit-signature-line');

    const meta = document.createElement('div');
    meta.classList.add('editkit-signature-meta');

    const name = document.createElement('span');
    name.classList.add('editkit-signature-name');
    name.textContent = 'Authorized Signatory';
    setRuntimeEditable(name, true);

    const date = document.createElement('span');
    date.classList.add('editkit-signature-date');
    date.textContent = `Date: ${new Date().toLocaleDateString()}`;
    setRuntimeEditable(date, true);

    meta.append(name, date);
    card.append(draw, line, meta);
    return card;
  }

  private createTocBlock(): HTMLElement {
    const toc = document.createElement('div');
    toc.classList.add('editkit-toc');
    toc.setAttribute('data-editkit-block', 'toc');

    const title = document.createElement('p');
    title.classList.add('editkit-toc-title');
    title.textContent = 'Table of contents';
    toc.appendChild(title);

    const headings = Array.from(this.editor.contentEl.querySelectorAll<HTMLElement>('h1, h2, h3'));
    if (headings.length === 0) {
      const empty = document.createElement('p');
      empty.classList.add('editkit-toc-empty');
      empty.textContent = 'No headings yet';
      toc.appendChild(empty);
      return toc;
    }

    const list = document.createElement('ul');
    list.classList.add('editkit-toc-list');
    for (const heading of headings) {
      const entry = document.createElement('li');
      entry.textContent = heading.textContent || '';
      list.appendChild(entry);
    }
    toc.appendChild(list);
    return toc;
  }
}
