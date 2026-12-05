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

  getDocument<T extends EditorJSON = EditorJSON>(): T | null {
    return (this.state.get('json') as T | undefined) ?? null;
  }

  setDocument(document: EditorJSON): void {
    this.doc.transact(() => this.state.set('json', document), this.localOrigin);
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
