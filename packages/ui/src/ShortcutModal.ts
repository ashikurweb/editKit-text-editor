import type { EditKitEditor } from '@editkit/core';
import { Modal } from './Modal';

export interface ShortcutEntry {
  keys: string;
  description: string;
  category?: string;
}

const STATIC_SHORTCUTS: ShortcutEntry[] = [
  { keys: 'Ctrl/Cmd+B', description: 'Bold', category: 'Formatting' },
  { keys: 'Ctrl/Cmd+I', description: 'Italic', category: 'Formatting' },
  { keys: 'Ctrl/Cmd+U', description: 'Underline', category: 'Formatting' },
  { keys: 'Ctrl/Cmd+Shift+S', description: 'Strikethrough', category: 'Formatting' },
  { keys: 'Ctrl/Cmd+K', description: 'Insert link', category: 'Formatting' },
  { keys: 'Ctrl/Cmd+Z', description: 'Undo', category: 'History' },
  { keys: 'Ctrl/Cmd+Shift+Z', description: 'Redo', category: 'History' },
  { keys: 'Tab', description: 'Insert tab / indent', category: 'Editing' },
  { keys: 'Enter', description: 'New paragraph', category: 'Editing' },
  { keys: 'Ctrl/Cmd+F', description: 'Find', category: 'Find & Replace' },
  { keys: 'Ctrl/Cmd+H', description: 'Replace', category: 'Find & Replace' },
  { keys: 'Ctrl/Cmd+Shift+F', description: 'Toggle fullscreen', category: 'View' },
  { keys: 'Ctrl/Cmd+/', description: 'Keyboard shortcuts', category: 'General' },
  { keys: '/', description: 'Open slash menu', category: 'General' },
  { keys: 'Escape', description: 'Close menu or dialog', category: 'General' },
];

export class ShortcutModal extends Modal {
  constructor(editor: EditKitEditor) {
    super(editor, {
      title: 'Keyboard shortcuts',
      className: 'editkit-sc-modal',
      maxWidth: '560px',
    });
    this.modalEl.tabIndex = -1;
    this.modalEl.setAttribute('aria-label', 'Keyboard shortcuts');
  }

  override show(): void {
    this._render();
    super.show();
    this.modalEl.focus({ preventScroll: true });
  }

  private _extensionEntries(): ShortcutEntry[] {
    const manager = this.editor.extensionManager as unknown as {
      getAllKeyboardShortcuts?: () => unknown;
    };
    let source: unknown;
    try {
      source = manager.getAllKeyboardShortcuts?.();
    } catch {
      return [];
    }
    if (!source) return [];

    const entries: ShortcutEntry[] = [];
    try {
      if (Array.isArray(source)) {
        for (const item of source) {
          if (typeof item === 'string') {
            entries.push({ keys: item, description: '', category: 'Extensions' });
            continue;
          }
          if (Array.isArray(item)) {
            const keys = typeof item[0] === 'string' ? item[0] : '';
            const description = typeof item[1] === 'string' ? item[1] : '';
            if (keys) entries.push({ keys, description, category: 'Extensions' });
            continue;
          }
          if (item && typeof item === 'object') {
            const record = item as Record<string, unknown>;
            const rawKeys = record.keys ?? record.key ?? record.combo;
            const rawDescription = record.description ?? record.label ?? record.title;
            const keys = typeof rawKeys === 'string' ? rawKeys : '';
            const description = typeof rawDescription === 'string' ? rawDescription : '';
            const category = typeof record.category === 'string' ? record.category : 'Extensions';
            if (keys) entries.push({ keys, description, category });
          }
        }
      } else if (typeof source === 'object') {
        for (const [keys, value] of Object.entries(source as Record<string, unknown>)) {
          entries.push({
            keys,
            description: typeof value === 'string' ? value : '',
            category: 'Extensions',
          });
        }
      }
    } catch {
      return entries;
    }
    return entries;
  }

  private _render(): void {
    const seen = new Set<string>();
    const entries: ShortcutEntry[] = [];
    for (const entry of STATIC_SHORTCUTS) {
      seen.add(entry.keys.toLowerCase());
      entries.push(entry);
    }
    for (const entry of this._extensionEntries()) {
      const key = entry.keys.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      entries.push(entry);
    }

    const groups = new Map<string, ShortcutEntry[]>();
    for (const entry of entries) {
      const category = entry.category || 'General';
      const group = groups.get(category);
      if (group) group.push(entry);
      else groups.set(category, [entry]);
    }

    this.bodyEl.replaceChildren();
    for (const [category, items] of groups) {
      const groupEl = document.createElement('section');
      groupEl.className = 'editkit-sc-group';

      const heading = document.createElement('h4');
      heading.className = 'editkit-sc-group-title';
      heading.textContent = category;

      const listEl = document.createElement('div');
      listEl.className = 'editkit-sc-list';
      listEl.setAttribute('role', 'list');
      listEl.setAttribute('aria-label', category);

      for (const item of items) {
        const row = document.createElement('div');
        row.className = 'editkit-sc-row';
        row.setAttribute('role', 'listitem');

        const keysEl = document.createElement('span');
        keysEl.className = 'editkit-sc-keys';
        this._appendKeys(keysEl, item.keys);

        const descriptionEl = document.createElement('span');
        descriptionEl.className = 'editkit-sc-description';
        descriptionEl.textContent = item.description;

        row.appendChild(keysEl);
        row.appendChild(descriptionEl);
        listEl.appendChild(row);
      }

      groupEl.appendChild(heading);
      groupEl.appendChild(listEl);
      this.bodyEl.appendChild(groupEl);
    }
  }

  private _appendKeys(container: HTMLElement, keys: string): void {
    const parts = keys.split('+').map((part) => part.trim()).filter(Boolean);
    if (parts.length === 0) {
      container.textContent = keys;
      return;
    }
    parts.forEach((part, index) => {
      if (index > 0) {
        const separator = document.createElement('span');
        separator.className = 'editkit-sc-separator';
        separator.textContent = '+';
        container.appendChild(separator);
      }
      const key = document.createElement('kbd');
      key.className = 'editkit-sc-key';
      key.textContent = part;
      container.appendChild(key);
    });
  }
}
