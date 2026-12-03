import ReactRuntime from 'react';
import type * as React from 'react';

export type EditKitContentTheme = 'light' | 'dark' | 'auto';

export interface EditKitContentProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children' | 'dangerouslySetInnerHTML'> {
  /** Pre-sanitized EditKit HTML string (for example from DOMPurify or a server sanitizer). */
  html: string;
  /** Optional theme scope applied via `data-editkit-theme`. */
  theme?: EditKitContentTheme;
}

/**
 * Zero-editor-JS, React Server Component–safe viewer for saved EditKit HTML.
 * Pair with `editkit-text-editor/content.css` or `@editkit/ui/content.css`.
 */
export function EditKitContent({
  html,
  theme,
  className = '',
  ...rest
}: EditKitContentProps): React.ReactElement {
  const themeAttr = theme === 'light' || theme === 'dark' ? theme : undefined;
  const mergedClassName = className ? `editkit-content ${className}` : 'editkit-content';

  return ReactRuntime.createElement('div', {
    ...rest,
    className: mergedClassName,
    'data-editkit': '',
    ...(themeAttr ? { 'data-editkit-theme': themeAttr } : {}),
    dangerouslySetInnerHTML: { __html: html },
  });
}
