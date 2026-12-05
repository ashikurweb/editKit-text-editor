import type { CollaborationPresence, CollaborationProvider, EditKitEditor, SavedSelection } from '@editkit/core';

function resolvePath(root: Node, path: number[]): Node | null {
  let current: Node | null = root;
  for (const index of path) {
    current = current?.childNodes[index] ?? null;
  }
  return current;
}

/** Accessible, DOM-only rendering layer for remote presence and cursors. */
export class CollaborationPresenceLayer {
  readonly element: HTMLElement;
  private readonly editor: EditKitEditor;
  private readonly markers = new Map<string, HTMLElement>();
  private stopProvider?: () => void;

  constructor(editor: EditKitEditor) {
    this.editor = editor;
    this.element = document.createElement('div');
    this.element.className = 'editkit-collaboration-presence';
    this.element.setAttribute('aria-live', 'polite');
    this.element.setAttribute('aria-label', 'Collaborators');
  }

  mount(container: HTMLElement = this.editor.root): void {
    const style = window.getComputedStyle(container);
    if (style.position === 'static') container.style.position = 'relative';
    container.appendChild(this.element);
  }

  update(presence: CollaborationPresence[]): void {
    const active = new Set(presence.map(user => user.clientId));
    for (const [clientId, marker] of this.markers) {
      if (!active.has(clientId)) {
        marker.remove();
        this.markers.delete(clientId);
      }
    }

    for (const user of presence) {
      let marker = this.markers.get(user.clientId);
      if (!marker) {
        marker = document.createElement('div');
        marker.className = 'editkit-collaboration-presence-marker';
        marker.setAttribute('role', 'status');
        this.element.appendChild(marker);
        this.markers.set(user.clientId, marker);
      }
      const label = user.name || user.clientId;
      marker.textContent = label;
      marker.setAttribute('aria-label', `${label} is editing`);
      if (user.color) marker.style.setProperty('--editkit-presence-color', user.color);
      this._positionMarker(marker, user.selection);
    }
  }

  /** Subscribe this layer to a collaboration provider's awareness updates. */
  bind(provider: Pick<CollaborationProvider, 'onPresence'>): () => void {
    this.stopProvider?.();
    this.stopProvider = provider.onPresence?.(presence => this.update(presence))
      ?? (() => undefined);
    return () => {
      this.stopProvider?.();
      this.stopProvider = undefined;
    };
  }

  clear(): void { this.update([]); }

  destroy(): void {
    this.stopProvider?.();
    this.stopProvider = undefined;
    this.clear();
    this.element.remove();
  }

  private _positionMarker(marker: HTMLElement, selection?: SavedSelection | null): void {
    if (!selection) {
      marker.style.removeProperty('top');
      marker.style.removeProperty('left');
      return;
    }
    const anchor = resolvePath(this.editor.contentEl, selection.anchorPath);
    if (!anchor) return;
    try {
      const range = document.createRange();
      range.setStart(anchor, Math.min(selection.anchorOffset, anchor.textContent?.length ?? anchor.childNodes.length));
      range.collapse(true);
      const rect = range.getBoundingClientRect();
      const rootRect = this.editor.root.getBoundingClientRect();
      marker.style.left = `${Math.max(0, rect.left - rootRect.left)}px`;
      marker.style.top = `${Math.max(0, rect.top - rootRect.top)}px`;
    } catch {
      marker.style.removeProperty('top');
      marker.style.removeProperty('left');
    }
  }
}
