import type { SavedSelection } from './types';

/** Serializable presence information supplied by a collaboration provider. */
export interface CollaborationPresence {
  clientId: string;
  name?: string;
  color?: string;
  selection?: SavedSelection | null;
  metadata?: Record<string, unknown>;
}

/** Minimal provider contract for CRDT adapters such as Yjs. */
export interface CollaborationProvider {
  connect(): void | Promise<void>;
  disconnect(): void | Promise<void>;
  applyLocalUpdate(update: string | Uint8Array): void | Promise<void>;
  onRemoteUpdate(callback: (update: string | Uint8Array) => void): () => void;
  onPresence?(callback: (presence: CollaborationPresence[]) => void): () => void;
  getPresence?(): CollaborationPresence[];
}

/** Configuration for a future collaboration session. */
export interface CollaborationConfig {
  provider: CollaborationProvider;
  room?: string;
  user?: Omit<CollaborationPresence, 'clientId'>;
}
