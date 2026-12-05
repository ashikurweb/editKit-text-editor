export type TrackChangeKind = 'insert' | 'delete' | 'format';
export type TrackChangeStatus = 'pending' | 'accepted' | 'rejected';

export interface TrackChangeRange {
  path: number[];
  from: number;
  to: number;
}

export interface TrackChange {
  id: string;
  kind: TrackChangeKind;
  authorId: string;
  authorName?: string;
  createdAt: string;
  range: TrackChangeRange;
  before?: string;
  after?: string;
  status: TrackChangeStatus;
}

export class TrackChangeSet {
  private readonly changes = new Map<string, TrackChange>();

  constructor(initial: TrackChange[] = []) {
    for (const change of initial) this.changes.set(change.id, { ...change, range: { ...change.range, path: [...change.range.path] } });
  }

  add(change: Omit<TrackChange, 'status'> & { status?: TrackChangeStatus }): TrackChange {
    if (this.changes.has(change.id)) throw new Error(`Track change already exists: ${change.id}`);
    const stored: TrackChange = {
      ...change,
      status: change.status ?? 'pending',
      range: { ...change.range, path: [...change.range.path] },
    };
    this.changes.set(stored.id, stored);
    return { ...stored, range: { ...stored.range, path: [...stored.range.path] } };
  }

  get(id: string): TrackChange | null {
    const change = this.changes.get(id);
    return change ? { ...change, range: { ...change.range, path: [...change.range.path] } } : null;
  }

  list(status?: TrackChangeStatus): TrackChange[] {
    return [...this.changes.values()]
      .filter(change => !status || change.status === status)
      .map(change => ({ ...change, range: { ...change.range, path: [...change.range.path] } }));
  }

  accept(id: string): TrackChange {
    return this._setStatus(id, 'accepted');
  }

  reject(id: string): TrackChange {
    return this._setStatus(id, 'rejected');
  }

  toJSON(): TrackChange[] { return this.list(); }

  private _setStatus(id: string, status: TrackChangeStatus): TrackChange {
    const change = this.changes.get(id);
    if (!change) throw new Error(`Unknown track change: ${id}`);
    change.status = status;
    return this.get(id)!;
  }
}
