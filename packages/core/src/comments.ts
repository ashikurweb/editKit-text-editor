export interface CommentAnchor {
  path: number[];
  from: number;
  to: number;
}

export interface InlineComment {
  id: string;
  authorId: string;
  authorName?: string;
  body: string;
  createdAt: string;
  resolved: boolean;
  anchor: CommentAnchor;
  mentions?: string[];
}

export interface CommentThread extends InlineComment {
  replies: InlineComment[];
}

export interface MentionSuggestion {
  id: string;
  label: string;
}

export interface CommentTextEdit {
  path: number[];
  from: number;
  to: number;
  insertedLength: number;
}

function cloneComment(comment: InlineComment): InlineComment {
  return { ...comment, anchor: { ...comment.anchor, path: [...comment.anchor.path] }, mentions: comment.mentions ? [...comment.mentions] : undefined };
}

function cloneThread(thread: CommentThread): CommentThread {
  return { ...cloneComment(thread), replies: thread.replies.map(cloneComment) };
}

/** Detect @mention tokens without interpreting or injecting HTML. */
export function findMentions(text: string): string[] {
  const token = '[\\p{L}\\p{N}\\p{M}_-]+';
  const mentionPattern = new RegExp(`(^|\\s)@(${token}(?:\\.${token})*)`, 'gu');
  return [...new Set(Array.from(text.matchAll(mentionPattern), match => match[2]))];
}

export function createCommentThread(input: Omit<CommentThread, 'replies'> & { replies?: InlineComment[] }): CommentThread {
  return {
    ...input,
    mentions: input.mentions ?? findMentions(input.body).map(name => `@${name}`),
    replies: (input.replies ?? []).map(cloneComment),
  };
}

/** In-memory comment store with immutable reads for UI and persistence adapters. */
export class CommentThreadStore {
  private readonly threads = new Map<string, CommentThread>();

  constructor(initial: CommentThread[] = []) {
    for (const thread of initial) this.threads.set(thread.id, cloneThread(thread));
  }

  add(thread: CommentThread): CommentThread {
    if (this.threads.has(thread.id)) throw new Error(`Comment thread already exists: ${thread.id}`);
    const stored = cloneThread(thread);
    this.threads.set(stored.id, stored);
    return cloneThread(stored);
  }

  reply(threadId: string, reply: InlineComment): CommentThread {
    const thread = this.threads.get(threadId);
    if (!thread) throw new Error(`Unknown comment thread: ${threadId}`);
    thread.replies.push(cloneComment(reply));
    return cloneThread(thread);
  }

  resolve(threadId: string, resolved = true): CommentThread {
    const thread = this.threads.get(threadId);
    if (!thread) throw new Error(`Unknown comment thread: ${threadId}`);
    thread.resolved = resolved;
    return cloneThread(thread);
  }

  get(threadId: string): CommentThread | null {
    const thread = this.threads.get(threadId);
    return thread ? cloneThread(thread) : null;
  }

  list(options: { resolved?: boolean } = {}): CommentThread[] {
    return [...this.threads.values()]
      .filter(thread => options.resolved === undefined || thread.resolved === options.resolved)
      .map(cloneThread);
  }

  toJSON(): CommentThread[] { return this.list(); }
}

/** Remap comment offsets after a text edit at the same JSON path. */
export function remapCommentAnchor(anchor: CommentAnchor, edit: CommentTextEdit): CommentAnchor {
  if (stablePath(anchor.path) !== stablePath(edit.path)) return { ...anchor, path: [...anchor.path] };
  const removedLength = Math.max(0, edit.to - edit.from);
  const delta = edit.insertedLength - removedLength;
  const shift = (offset: number): number => {
    if (offset <= edit.from) return offset;
    if (offset >= edit.to) return Math.max(edit.from + edit.insertedLength, offset + delta);
    return edit.from + edit.insertedLength;
  };
  const from = shift(anchor.from);
  const to = Math.max(from, shift(anchor.to));
  return { path: [...anchor.path], from, to };
}

export function remapCommentThreads(threads: CommentThread[], edit: CommentTextEdit): CommentThread[] {
  return threads.map(thread => ({
    ...cloneThread(thread),
    anchor: remapCommentAnchor(thread.anchor, edit),
    replies: thread.replies.map(reply => ({ ...cloneComment(reply), anchor: remapCommentAnchor(reply.anchor, edit) })),
  }));
}

function stablePath(path: number[]): string { return path.join('.'); }
