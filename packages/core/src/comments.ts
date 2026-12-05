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
    replies: input.replies ?? [],
  };
}
