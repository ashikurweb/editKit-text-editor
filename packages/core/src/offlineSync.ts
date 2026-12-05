export interface PendingSyncUpdate {
  id: string;
  payload: string | Uint8Array;
  createdAt: string;
}

export interface OfflineSyncStorage {
  load(): Promise<PendingSyncUpdate[]>;
  save(updates: PendingSyncUpdate[]): Promise<void>;
}

export interface OfflineSyncQueueOptions {
  initial?: PendingSyncUpdate[];
  idFactory?: () => string;
  now?: () => string;
}

/** Ordered offline update queue that only removes an update after delivery succeeds. */
export class OfflineSyncQueue {
  private readonly queue: PendingSyncUpdate[];
  private readonly idFactory: () => string;
  private readonly now: () => string;
  private draining: Promise<number> | null = null;

  constructor(options: OfflineSyncQueueOptions = {}) {
    this.queue = (options.initial ?? []).map(update => ({ ...update }));
    this.idFactory = options.idFactory ?? (() => `sync-${Date.now()}-${this.queue.length + 1}`);
    this.now = options.now ?? (() => new Date().toISOString());
  }

  enqueue(payload: string | Uint8Array): PendingSyncUpdate {
    const update = { id: this.idFactory(), payload, createdAt: this.now() };
    this.queue.push(update);
    return { ...update };
  }

  size(): number { return this.queue.length; }
  peek(): PendingSyncUpdate | null { return this.queue[0] ? { ...this.queue[0] } : null; }
  list(): PendingSyncUpdate[] { return this.queue.map(update => ({ ...update })); }

  async restore(storage: OfflineSyncStorage): Promise<number> {
    const updates = await storage.load();
    this.queue.splice(0, this.queue.length, ...updates.map(update => ({ ...update })));
    return this.queue.length;
  }

  async persist(storage: OfflineSyncStorage): Promise<void> {
    await storage.save(this.toJSON());
  }

  async drain(send: (update: PendingSyncUpdate) => Promise<void>): Promise<number> {
    if (this.draining) return this.draining;
    this.draining = this._drain(send).finally(() => { this.draining = null; });
    return this.draining;
  }

  private async _drain(send: (update: PendingSyncUpdate) => Promise<void>): Promise<number> {
    let delivered = 0;
    while (this.queue.length > 0) {
      const update = this.queue[0];
      await send({ ...update });
      this.queue.shift();
      delivered++;
    }
    return delivered;
  }

  toJSON(): PendingSyncUpdate[] { return this.list(); }
}
