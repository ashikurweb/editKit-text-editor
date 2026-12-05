import type { EditKitEditor } from './Editor';
import type { EditorJSON } from './types';

export interface PersistenceAdapter {
  load(): Promise<EditorJSON | null>;
  save(document: EditorJSON): Promise<void>;
}

export class PersistenceConflictError extends Error {
  readonly remote: EditorJSON;

  constructor(remote: EditorJSON) {
    super('Persistence conflict: the stored document changed before save');
    this.name = 'PersistenceConflictError';
    this.remote = JSON.parse(JSON.stringify(remote)) as EditorJSON;
  }
}

export interface PersistenceConflictContext {
  local: EditorJSON;
  remote: EditorJSON;
}

export interface AutosaveOptions {
  delay?: number;
  retries?: number;
  onError?: (error: unknown) => void;
  onConflict?: (context: PersistenceConflictContext) => EditorJSON | null | Promise<EditorJSON | null>;
}

/** Debounced, retrying autosave controller for any persistence backend. */
export class AutosaveController {
  private readonly adapter: PersistenceAdapter;
  private readonly delay: number;
  private readonly retries: number;
  private readonly onError?: (error: unknown) => void;
  private readonly onConflict?: AutosaveOptions['onConflict'];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: EditorJSON | null = null;
  private saving: Promise<void> | null = null;
  private disposed = false;

  constructor(adapter: PersistenceAdapter, options: AutosaveOptions = {}) {
    this.adapter = adapter;
    this.delay = options.delay ?? 500;
    this.retries = Math.max(0, options.retries ?? 2);
    this.onError = options.onError;
    this.onConflict = options.onConflict;
  }

  schedule(document: EditorJSON): void {
    if (this.disposed) return;
    this.pending = JSON.parse(JSON.stringify(document)) as EditorJSON;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.delay);
  }

  async flush(): Promise<void> {
    if (this.disposed || !this.pending) return;
    if (this.saving) return this.saving;
    const document = this.pending;
    this.pending = null;
    this.saving = this._saveWithRetry(document).finally(() => { this.saving = null; });
    return this.saving;
  }

  /** Keep an editor's local changes on the autosave schedule until unbound. */
  bind(editor: Pick<EditKitEditor, 'getJSON' | 'on'>): () => void {
    const schedule = () => this.schedule(editor.getJSON());
    const stopUpdate = editor.on('update', schedule);
    const stopContent = editor.on('contentSet', schedule);
    return () => {
      stopUpdate();
      stopContent();
    };
  }

  /** Load the latest persisted document into an editor when one exists. */
  async restore(editor: Pick<EditKitEditor, 'setJSON'>): Promise<boolean> {
    if (this.disposed) return false;
    const document = await this.adapter.load();
    if (!document) return false;
    editor.setJSON(document);
    return true;
  }

  cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending = null;
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
  }

  private async _saveWithRetry(document: EditorJSON): Promise<void> {
    let lastError: unknown;
    let candidate = document;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        await this.adapter.save(candidate);
        return;
      } catch (error) {
        lastError = error;
        if (error instanceof PersistenceConflictError) {
          if (!this.onConflict) break;
          const resolved = await this.onConflict({ local: candidate, remote: error.remote });
          if (!resolved) break;
          candidate = JSON.parse(JSON.stringify(resolved)) as EditorJSON;
        }
      }
    }
    this.onError?.(lastError);
    throw lastError;
  }
}
