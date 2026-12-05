import * as Y from 'yjs';
import type {
  CollaborationConfig,
  CollaborationPresence,
  CollaborationProvider,
  EditKitEditor,
  EditorJSON,
} from '@editkit/core';

export interface YjsAdapterOptions {
  doc?: Y.Doc;
  room?: string;
  clientId?: string;
}

function cloneDocument<T extends EditorJSON>(document: T): T {
  return JSON.parse(JSON.stringify(document)) as T;
}

function stableValue(value: unknown): string {
  return JSON.stringify(value);
}

function mergeValue(base: unknown, first: unknown, second: unknown): unknown {
  if (stableValue(first) === stableValue(base)) return second;
  if (stableValue(second) === stableValue(base) || stableValue(first) === stableValue(second)) return first;
  if (typeof base === 'string' && typeof first === 'string' && typeof second === 'string') {
    if (first.includes(second)) return first;
    if (second.includes(first)) return second;
    if (first.startsWith(base) && second.startsWith(base)) {
      const firstSuffix = first.slice(base.length);
      const secondSuffix = second.slice(base.length);
      if (!firstSuffix) return second;
      if (!secondSuffix) return first;
      if (firstSuffix.includes(secondSuffix)) return first;
      if (secondSuffix.includes(firstSuffix)) return second;
      return `${base}${[firstSuffix, secondSuffix].sort().join('')}`;
    }
    let prefixLength = 0;
    while (prefixLength < first.length && prefixLength < second.length && first[prefixLength] === second[prefixLength]) prefixLength++;
    let suffixLength = 0;
    while (suffixLength < first.length - prefixLength && suffixLength < second.length - prefixLength
      && first[first.length - suffixLength - 1] === second[second.length - suffixLength - 1]) suffixLength++;
    const prefix = first.slice(0, prefixLength);
    const suffix = suffixLength ? first.slice(first.length - suffixLength) : '';
    const firstMiddle = first.slice(prefixLength, first.length - suffixLength || undefined);
    const secondMiddle = second.slice(prefixLength, second.length - suffixLength || undefined);
    return `${prefix}${[firstMiddle, secondMiddle].filter(Boolean).sort().join(' / ')}${suffix}`;
  }
  if (Array.isArray(base) && Array.isArray(first) && Array.isArray(second)) {
    const length = Math.max(base.length, first.length, second.length);
    return Array.from({ length }, (_, index) => {
      const baseItem = base[index];
      const firstItem = first[index];
      const secondItem = second[index];
      if (firstItem === undefined) return secondItem;
      if (secondItem === undefined) return firstItem;
      if (baseItem === undefined) return stableValue(firstItem) <= stableValue(secondItem) ? firstItem : secondItem;
      return mergeValue(baseItem, firstItem, secondItem);
    });
  }
  if (base && first && second && typeof base === 'object' && typeof first === 'object' && typeof second === 'object') {
    const keys = new Set([...Object.keys(base), ...Object.keys(first), ...Object.keys(second)]);
    const merged: Record<string, unknown> = {};
    for (const key of [...keys].sort()) {
      const value = mergeValue((base as Record<string, unknown>)[key], (first as Record<string, unknown>)[key], (second as Record<string, unknown>)[key]);
      if (value !== undefined) merged[key] = value;
    }
    return merged;
  }
  return first;
}

/**
 * Transport-neutral Yjs adapter. A websocket provider can exchange the
 * encoded updates returned by Yjs; this class owns document state and loop
 * prevention but never opens a network connection itself.
 */
export class YjsCollaborationAdapter implements CollaborationProvider {
  readonly doc: Y.Doc;
  readonly room?: string;
  readonly clientId: string;
  private readonly state: Y.Map<unknown>;
  private readonly clientDocuments: Y.Map<EditorJSON>;
  private readonly localOrigin = {};
  private readonly remoteOrigin = {};
  private connected = false;
  private updateListeners = new Set<(update: string | Uint8Array) => void>();
  private appliedUpdateListeners = new Set<(update: string | Uint8Array) => void>();
  private presenceListeners = new Set<(presence: CollaborationPresence[]) => void>();
  private presence: CollaborationPresence[] = [];

  constructor(options: YjsAdapterOptions = {}) {
    this.doc = options.doc ?? new Y.Doc();
    this.room = options.room;
    this.clientId = options.clientId ?? String(this.doc.clientID);
    this.state = this.doc.getMap('editkit');
    this.clientDocuments = this.doc.getMap<EditorJSON>('editkit-client-documents');
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (!this.connected || origin === this.remoteOrigin) return;
      for (const listener of this.updateListeners) listener(update);
    });
  }

  connect(): void { this.connected = true; }
  disconnect(): void { this.connected = false; }

  applyLocalUpdate(update: string | Uint8Array): void {
    const encoded = typeof update === 'string' ? new TextEncoder().encode(update) : update;
    Y.applyUpdate(this.doc, encoded, this.remoteOrigin);
    for (const listener of this.appliedUpdateListeners) listener(encoded);
  }

  onRemoteUpdate(callback: (update: string | Uint8Array) => void): () => void {
    this.updateListeners.add(callback);
    return () => this.updateListeners.delete(callback);
  }

  onAppliedUpdate(callback: (update: string | Uint8Array) => void): () => void {
    this.appliedUpdateListeners.add(callback);
    return () => this.appliedUpdateListeners.delete(callback);
  }

  onPresence(callback: (presence: CollaborationPresence[]) => void): () => void {
    this.presenceListeners.add(callback);
    callback(this.presence);
    return () => this.presenceListeners.delete(callback);
  }

  getPresence(): CollaborationPresence[] { return [...this.presence]; }

  setPresence(presence: CollaborationPresence[]): void {
    this.presence = [...presence];
    for (const listener of this.presenceListeners) listener(this.getPresence());
  }

  /** Publish one editor's selection as this client's awareness snapshot. */
  bindPresence(editor: EditKitEditor, user: Omit<CollaborationPresence, 'clientId' | 'selection'>): () => void {
    const publish = () => this.setPresence([{ ...user, clientId: this.clientId, selection: editor.getSelection() }]);
    const stopSelection = editor.on('selectionUpdate', publish);
    const stopUpdate = editor.on('update', publish);
    publish();
    return () => {
      stopSelection();
      stopUpdate();
      this.setPresence([]);
    };
  }

  getDocument<T extends EditorJSON = EditorJSON>(): T | null {
    const base = this.state.get('base') as T | undefined;
    if (!base) return (this.state.get('json') as T | undefined) ?? null;
    let merged: T = cloneDocument(base);
    for (const clientId of [...this.clientDocuments.keys()].sort()) {
      const document = this.clientDocuments.get(clientId);
      if (document) merged = mergeValue(base, merged, document) as T;
    }
    return merged;
  }

  setDocument(document: EditorJSON): void {
    const snapshot = cloneDocument(document);
    this.doc.transact(() => {
      if (!this.state.has('base')) this.state.set('base', snapshot);
      this.clientDocuments.set(this.clientId, snapshot);
      // Keep the legacy key readable for consumers that inspect the raw Y.Map.
      this.state.set('json', snapshot);
    }, this.localOrigin);
  }

  bind(editor: EditKitEditor): () => void {
    let applyingRemote = false;
    const stopRemote = this.onAppliedUpdate(() => {
      const document = this.getDocument();
      if (document) {
        applyingRemote = true;
        try {
          editor.setJSON(document);
        } finally {
          applyingRemote = false;
        }
      }
    });
    const syncLocal = () => {
      if (!applyingRemote) this.setDocument(editor.getJSON());
    };
    const stopLocal = editor.on('update', syncLocal);
    const stopContent = editor.on('contentSet', syncLocal);
    const initial = this.getDocument();
    if (initial) editor.setJSON(initial);
    else this.setDocument(editor.getJSON());
    return () => { stopRemote(); stopLocal(); stopContent(); };
  }
}

export function createYjsCollaborationAdapter(
  config: Omit<CollaborationConfig, 'provider'> & YjsAdapterOptions = {},
): YjsCollaborationAdapter {
  return new YjsCollaborationAdapter(config);
}

/** Connect two adapters through an in-memory transport for tests or local demos. */
export function connectYjsAdapters(
  first: YjsCollaborationAdapter,
  second: YjsCollaborationAdapter,
): () => void {
  first.connect();
  second.connect();
  const stopFirst = first.onRemoteUpdate(update => second.applyLocalUpdate(update));
  const stopSecond = second.onRemoteUpdate(update => first.applyLocalUpdate(update));
  return () => {
    stopFirst();
    stopSecond();
    first.disconnect();
    second.disconnect();
  };
}
