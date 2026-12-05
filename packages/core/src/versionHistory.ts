import type { EditorJSON } from './types';

export interface DocumentVersion {
  id: string;
  label?: string;
  createdAt: string;
  document: EditorJSON;
}

function cloneDocument(document: EditorJSON): EditorJSON {
  return JSON.parse(JSON.stringify(document)) as EditorJSON;
}

/** In-memory version history that can be persisted by an application adapter. */
export class VersionHistory {
  private readonly versions = new Map<string, DocumentVersion>();

  constructor(initial: DocumentVersion[] = []) {
    for (const version of initial) {
      this.versions.set(version.id, { ...version, document: cloneDocument(version.document) });
    }
  }

  create(document: EditorJSON, options: { id?: string; label?: string; createdAt?: string } = {}): DocumentVersion {
    const id = options.id ?? `version-${Date.now()}-${this.versions.size + 1}`;
    if (this.versions.has(id)) throw new Error(`Document version already exists: ${id}`);
    const version: DocumentVersion = {
      id,
      label: options.label,
      createdAt: options.createdAt ?? new Date().toISOString(),
      document: cloneDocument(document),
    };
    this.versions.set(id, version);
    return this.get(id)!;
  }

  list(): DocumentVersion[] {
    return [...this.versions.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(version => ({ ...version, document: cloneDocument(version.document) }));
  }

  get(id: string): DocumentVersion | null {
    const version = this.versions.get(id);
    return version ? { ...version, document: cloneDocument(version.document) } : null;
  }

  restore(id: string): EditorJSON {
    const version = this.get(id);
    if (!version) throw new Error(`Unknown document version: ${id}`);
    return version.document;
  }

  remove(id: string): boolean { return this.versions.delete(id); }

  toJSON(): DocumentVersion[] { return this.list(); }
}
