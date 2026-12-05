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

  /** Apply a review decision to a JSON snapshot and update the review status. */
  apply(document: EditorJSON, id: string, decision: 'accept' | 'reject'): EditorJSON {
    const change = this.changes.get(id);
    if (!change) throw new Error(`Unknown track change: ${id}`);
    const next = JSON.parse(JSON.stringify(document)) as EditorJSON;
    const shouldRemove = (change.kind === 'delete' && decision === 'accept')
      || (change.kind === 'insert' && decision === 'reject');
    if (shouldRemove) {
      const node = change.range.path.reduce<NodeJSON | undefined>((current, index) => current?.content?.[index], next);
      if (!node?.text) throw new Error(`Track change range does not point to a text node: ${id}`);
      const from = Math.max(0, Math.min(change.range.from, node.text.length));
      const to = Math.max(from, Math.min(change.range.to, node.text.length));
      node.text = `${node.text.slice(0, from)}${node.text.slice(to)}`;
    }
    this._setStatus(id, decision === 'accept' ? 'accepted' : 'rejected');
    return next;
  }

  private _setStatus(id: string, status: TrackChangeStatus): TrackChange {
    const change = this.changes.get(id);
    if (!change) throw new Error(`Unknown track change: ${id}`);
    change.status = status;
    return this.get(id)!;
  }
}
import type { EditorJSON, NodeJSON } from './types';
