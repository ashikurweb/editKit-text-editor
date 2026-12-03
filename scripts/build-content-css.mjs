#!/usr/bin/env node
/**
 * Builds packages/ui/src/styles/content.css from editor.css.
 *
 * content.css is for pages that only display saved EditKit HTML (a blog post,
 * a product page): the design tokens and every rule for persisted content —
 * typography, tables, task lists, panels and the content blocks — without the
 * editor chrome (toolbar, menus, modals, pickers, resize handles) and without
 * the remote Google Fonts import that only the editor's font picker needs.
 *
 * It is generated rather than hand-written so it can never drift from
 * editor.css. Run with `--check` to fail when the committed file is stale.
 */
import { readFile, writeFile } from 'node:fs/promises';

const stylesDir = new URL('../packages/ui/src/styles/', import.meta.url);
const sourceFile = new URL('editor.css', stylesDir);
const targetFile = new URL('content.css', stylesDir);

/**
 * Classes of persisted content: the blocks in BlockControls' BLOCK_SELECTOR and
 * ContentHydration, their parts, and inline content (tables, task lists,
 * panels, code tokens). Everything else in editor.css is editor chrome, which
 * EditKit marks transient and never serializes.
 */
const CONTENT_CLASS = new RegExp(
  '^editkit-(?:content|table(?!-(?:overlay|col-resizer|row-resizer|menu|picker|grid|size|modal))|task|panel|chart|'
    + 'image-figure|image--|image-caption|figure|file-card|columns|column|faq|button-block|btn-element|cta|'
    + 'section-heading|sec-|pull-quote|pq-|hero|feature|fip|signature-(?:card|name|date|wrap|line|img)|math|'
    + 'decorative-divider|dec-div|toc|collapsible|embed|html-block|link-preview-(?:card|body|site|title|desc|image)|'
    + 'apple-emoji$|tok-|code-block|callout|highlight|mention|footnote|kbd|text-|align-|caption|quote|'
    + 'divider-line|list|checklist)',
);

/** The design-token blocks, kept whole so themes resolve exactly as in the editor. */
const TOKEN_SELECTOR = /^(?::root|\[data-editkit(?:-theme="(?:dark|light)")?\])$/;

/** Splits CSS into its top-level statements, skipping comments. */
export function* statements(css) {
  let i = 0;
  while (i < css.length) {
    while (i < css.length && /\s/.test(css[i])) i++;
    if (i >= css.length) break;
    if (css.startsWith('/*', i)) {
      i = css.indexOf('*/', i) + 2;
      continue;
    }

    let j = i;
    let parens = 0;
    let quote = null;
    for (; j < css.length; j++) {
      const c = css[j];
      if (quote) {
        if (c === quote && css[j - 1] !== '\\') quote = null;
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '(') parens++;
      else if (c === ')') parens--;
      else if (parens === 0 && (c === '{' || c === ';')) break;
    }
    const prelude = css.slice(i, j).trim();
    if (j >= css.length || css[j] === ';') {
      yield { prelude, body: null, raw: css.slice(i, j + 1) };
      i = j + 1;
      continue;
    }

    let k = j + 1;
    let depth = 1;
    quote = null;
    while (k < css.length && depth) {
      const c = css[k];
      if (quote) {
        if (c === quote && css[k - 1] !== '\\') quote = null;
      } else if (css.startsWith('/*', k)) {
        k = css.indexOf('*/', k) + 2;
        continue;
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      k++;
    }
    yield { prelude, body: css.slice(j + 1, k - 1), raw: css.slice(i, k) };
    i = k;
  }
}

/** Splits a selector list on top-level commas. */
export function selectors(prelude) {
  const out = [];
  let depth = 0;
  let current = '';
  for (const c of prelude) {
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if (c === ',' && depth === 0) {
      out.push(current.trim());
      current = '';
    } else current += c;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

function isContentSelector(selector) {
  if (selector.includes('.editkit-content')) return true;
  return [...selector.matchAll(/\.(editkit-[\w-]+)/g)].some(([, name]) => CONTENT_CLASS.test(name));
}

const GROUPING_AT_RULES = new Set(['@media', '@supports', '@container', '@layer']);

/** Keeps token and content rules, recursing into grouping at-rules. */
function keepContent(css, keyframes) {
  const kept = [];
  for (const { prelude, body, raw } of statements(css)) {
    if (prelude.startsWith('@import')) continue;
    if (prelude.startsWith('@keyframes') || prelude.startsWith('@-webkit-keyframes')) {
      keyframes.set(prelude.split(/\s+/)[1], raw.trim());
      continue;
    }
    if (prelude.startsWith('@')) {
      if (body !== null && GROUPING_AT_RULES.has(prelude.split(/\s+/)[0])) {
        const inner = keepContent(body, keyframes);
        if (inner) kept.push(`${prelude} {\n${inner}\n}`);
      } else {
        kept.push(raw.trim());
      }
      continue;
    }
    const list = selectors(prelude);
    if (list.every(selector => TOKEN_SELECTOR.test(selector))) {
      kept.push(raw.trim());
      continue;
    }
    // A rule shared by content and chrome keeps only its content selectors;
    // the declarations apply to those exactly as before.
    const contentSelectors = list.filter(isContentSelector);
    if (contentSelectors.length === list.length) kept.push(raw.trim());
    else if (contentSelectors.length) kept.push(`${contentSelectors.join(',\n')} {${body}}`);
  }
  return kept.join('\n\n');
}

export async function buildContentCss() {
  const editorCss = await readFile(sourceFile, 'utf8');
  const keyframes = new Map();
  const rules = keepContent(editorCss, keyframes);
  // Only the animations the kept rules use.
  const usedKeyframes = [...keyframes].filter(([name]) => new RegExp(`\\b${name}\\b`).test(rules));

  return [
    '/*',
    ' * EditKit content styles: saved EditKit HTML outside the editor.',
    ' * Generated from editor.css by scripts/build-content-css.mjs; do not edit.',
    ' * Theme: set data-editkit-theme="light" or "dark" on an ancestor.',
    ' */',
    '',
    rules,
    ...usedKeyframes.map(([, css]) => `\n${css}`),
    '',
  ].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const css = await buildContentCss();
  if (process.argv.includes('--check')) {
    const committed = await readFile(targetFile, 'utf8').catch(() => '');
    if (committed !== css) {
      console.error('packages/ui/src/styles/content.css is out of date. Run `node scripts/build-content-css.mjs`.');
      process.exit(1);
    }
    console.log('content.css is up to date.');
  } else {
    await writeFile(targetFile, css);
    console.log(`Wrote content.css (${css.length} bytes).`);
  }
}
