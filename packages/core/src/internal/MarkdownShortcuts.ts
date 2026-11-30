export type BlockShortcut =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6 }
  | { kind: 'bulletList' }
  | { kind: 'orderedList' }
  | { kind: 'taskList' }
  | { kind: 'blockquote' }
  | { kind: 'codeBlock' }
  | { kind: 'horizontalRule' };

export function matchBlockShortcut(text: string): BlockShortcut | null {
  const heading = /^(#{1,6})$/.exec(text);
  if (heading) return { kind: 'heading', level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6 };
  if (/^[-*]$/.test(text)) return { kind: 'bulletList' };
  if (/^\d+\.$/.test(text)) return { kind: 'orderedList' };
  if (/^\[\s?\]$/.test(text)) return { kind: 'taskList' };
  if (/^>$/.test(text)) return { kind: 'blockquote' };
  if (/^```$/.test(text)) return { kind: 'codeBlock' };
  if (/^---$/.test(text)) return { kind: 'horizontalRule' };
  return null;
}

export interface InlineShortcut {
  tag: 'strong' | 'em' | 'code' | 's';
  text: string;
  full: string;
}

export function matchInlineShortcut(beforeCaret: string): InlineShortcut | null {
  const patterns: Array<{ regex: RegExp; tag: InlineShortcut['tag'] }> = [
    { regex: /\*\*([^*\n]+)\*\*$/, tag: 'strong' },
    { regex: /~~([^~\n]+)~~$/, tag: 's' },
    { regex: /`([^`\n]+)`$/, tag: 'code' },
    { regex: /\*([^*\n]+)\*$/, tag: 'em' },
  ];
  for (const { regex, tag } of patterns) {
    const match = regex.exec(beforeCaret);
    if (match) return { tag, text: match[1], full: match[0] };
  }
  return null;
}
