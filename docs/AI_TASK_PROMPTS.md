# EditKit — Task prompts for coding agents

## ব্যবহারের নিয়ম

1. নিচের phase গুলো **ক্রম অনুযায়ী** করান (Phase 2 → 3 → …)। পরের phase আগের phase-এর উপর নির্ভর করে।
2. প্রতিবার AI-কে দুটো জিনিস একসাথে দিন: **"Shared rules"** অংশ + **একটা phase-এর prompt**।
3. একটা phase শেষ হলে নতুন branch-এ commit করান, তারপর Claude-কে বলুন: *"Phase X verify করো"*। Claude তখন phase-এর শেষে থাকা **Verification checklist** ধরে পরীক্ষা করবে।
4. কোনো phase-এ AI যদি বলে "done" কিন্তু `pnpm verify` fail করে, তাহলে কাজ শেষ হয়নি।

---

## Shared rules (paste this before every phase prompt)

```text
You are working in the EditKit monorepo (TypeScript rich text editor).
Read AGENTS.md and docs/ROADMAP.md first.

Repository facts:
- packages/core: editor engine (contenteditable, DOM is the source of truth,
  snapshot-based undo history). Only runtime dependency: dompurify.
- packages/ui: toolbar, bubble menu, table/image menus, modals, styles
  (packages/ui/src/styles/editor.css uses --editkit-* CSS variables, dark + light themes).
- packages/react, packages/vue, packages/svelte: framework integrations.
- src/ and types/: the umbrella package "editkit-text-editor" (hand-written .d.ts files; keep them in sync).
- Tests: node --test with jsdom in scripts/*.test.mjs. They import built dist output.
- `pnpm verify` = typecheck + all tests + build + package smoke test. CI runs it.

Hard rules:
1. No AI features of any kind.
2. Security: every HTML string that reaches the editor DOM must go through the
   editor sanitizer (editor.sanitize(), or _setHTML/_setContentHTML inside core).
   Never interpolate user-controlled values into HTML templates; create DOM nodes
   or escape. Add a case to scripts/security.test.mjs for anything that parses HTML.
3. Backward compatibility: do not rename or remove existing public APIs, options,
   CSS classes, or saved-HTML structures. Saved documents from older versions must
   still load and render.
4. No placeholders, dummy buttons, fake progress bars, or TODO stubs. If a feature
   cannot be finished, leave it out and say so.
5. Keep core dependencies minimal. Heavy libraries (syntax highlighting, DOCX, PDF)
   must be optional and lazy-loaded (dynamic import), never in the core bundle.
6. Every user-visible change: keyboard accessible, ARIA labels, works in light
   and dark themes, works on mobile width (≤ 640px).
7. Every change that edits the document must be a single undo step and must
   keep the caret/selection in a sensible place afterwards.
8. Add tests for new behavior (scripts/*.test.mjs, wired into `pnpm verify`).
9. Update docs/ROADMAP.md statuses, CHANGELOG.md (under "Unreleased"), and the
   relevant README sections.
10. Run `pnpm verify` at the end. It must pass. Report exactly what was built,
    what was tested, and what was left out.
11. Work on a new git branch. Do not publish to npm. Do not push to master.
```

---

## Phase 2 — Editor engine reliability

```text
Goal: make the core engine reliable enough for tables, comments and version history.

Implement in packages/core:
1. Transaction API: `editor.transact(fn)`. It commits pending debounced typing to
   history, runs fn, records exactly one history entry, and emits one "update".
   Use it in every existing command that mutates the DOM and currently calls
   _saveHistory()/_emitUpdate() manually.
2. Command chaining: `editor.chain().focus().bold().setTextAlign('center').run()`
   that runs as a single transaction. Also `editor.can().<command>()` for the
   formatting commands (bold, italic, heading, lists, link, undo, redo).
3. Replace document.execCommand in core (bold/italic/underline/strike/sub/sup
   toggles, createLink, unlink, removeFormat, insertText) with Range/DOM
   implementations that preserve the selection. Keep behavior identical for
   existing saved HTML (strong/em/u/s/sub/sup tags).
4. In packages/ui, replace the two execCommand('insertHTML') block inserts
   (_triggerFileUpload, _insertSignatureBlock in Toolbar.ts) with DOM node
   creation + editor.insertBlockNode inside a transaction.
5. JSON import: `editor.setJSON(doc)` that accepts the output of getJSON()
   (add `version: 2` with a schema that also covers links, images with attrs,
   panels, task items, tables with header cells, and custom blocks as an
   "htmlBlock" node holding sanitized HTML). Validate and normalize input;
   unknown node types become paragraphs with their text. getJSON → setJSON →
   getHTML must round-trip.
6. Text direction: `editor.commands.setTextDirection('ltr' | 'rtl' | 'auto')`
   on the active blocks (dir attribute), a `direction` config option, and a
   toolbar control behind a `direction` feature flag (default off).
7. Typed events: add "transaction", "historyChange" and "contentError" events
   to EditKitEvents with proper payload types.

Tests (jsdom): undo/redo after every converted command restores HTML and
selection; chain runs as one undo step; setJSON round-trips a document that
contains every block type; RTL attribute set/unset; Bengali and Arabic text
survives all formatting commands.
```

**Verification checklist (Claude):** run `pnpm verify`; grep that `execCommand` is gone from core and Toolbar inserts; check `transact`/`chain`/`can`/`setJSON` work in headless Chrome; undo counts are correct; old saved HTML samples still load unchanged; check the bundle size of core.

---

## Phase 3 — Everyday editing features

```text
Goal: modern editing UX. All features are UI-package features with core
commands where needed. Each one has a feature flag (default on unless noted).

1. Slash-command menu: typing "/" at the start of an empty block (or after a
   space) opens a searchable, keyboard-navigable menu (ArrowUp/Down, Enter,
   Escape) listing block types: headings, lists, task list, quote, code block,
   table, image, divider, callout, columns, math, and every existing insert-
   element block. Extensions can register items via a new
   `defineSlashCommands()` hook on Extension. Typing filters the list. Remove
   the "/query" text when an item is chosen. One undo step.
2. Find & replace dialog (Ctrl/Cmd+F, Ctrl/Cmd+H): case-sensitive and
   whole-word toggles, match count "3 of 12", next/previous, replace, replace
   all (one undo step). Highlight matches with the CSS Custom Highlight API
   when available, without mutating the document.
3. Word and character count: `editor.getStats()` returns words, characters,
   charactersWithoutSpaces, paragraphs, readingTimeMinutes. Must count
   Bengali, Arabic and CJK correctly (use Intl.Segmenter when available).
   Optional status bar below the editor (feature flag `statusBar`).
4. Full-screen / distraction-free mode: toggle button + Ctrl/Cmd+Shift+F,
   Escape exits, restores scroll position and focus.
5. Keyboard shortcut reference dialog (Ctrl/Cmd+/) listing all shortcuts,
   including ones registered by extensions.
6. Markdown shortcuts while typing: "# " … "###### ", "- ", "* ", "1. ",
   "[ ] ", "> ", "``` ", "---", **bold**, *italic*, `code`, ~~strike~~.
   Undo right after a shortcut reverts to the typed characters.
7. Code blocks: language selector, copy button, and syntax highlighting via an
   optional lazy-loaded highlighter (e.g. highlight.js core + selected
   languages, loaded with dynamic import only when a code block exists).
   Saved HTML: <pre data-language="ts"><code>…</code></pre>.
8. Table of contents block: inserts a list of links to headings and updates
   when headings change. Headings get stable ids (slug of text, de-duplicated).
9. Collapsible block (<details>/<summary>-style, editable summary and body).
   Update the sanitizer allowlist to keep it, and add a security test.

Tests: slash menu filter + insert, find/replace counts and replace-all undo,
stats for English/Bengali/Arabic, markdown shortcuts, TOC ids.
```

**Verification checklist (Claude):** keyboard-only walkthrough of every feature in headless Chrome; replace-all is one undo step; the highlighter is not in the core/ui main bundle (lazy chunk); the new tags survive the sanitizer, and dangerous `<details ontoggle>` is still blocked.

---

## Phase 4 — Advanced tables

```text
Goal: spreadsheet-grade table editing on top of the existing table system
(core table commands + TableFloatingMenu + resizers). Keep existing table
HTML compatible.

1. Multi-cell selection: mouse drag and Shift+Arrow/Shift+Click select a
   rectangular range; selected cells get a class (transient, not saved).
   Formatting commands (background, alignment, borders, clear) apply to all
   selected cells.
2. Merge cells (rectangular selection → one cell with colspan/rowspan,
   contents joined) and split cell (back into single cells). All other table
   commands (add/delete row/column, navigation, resize) must be correct with
   colspan/rowspan present — build a table grid map helper and use it
   everywhere.
3. Duplicate row / duplicate column.
4. Right-click context menu on cells with all table actions (keyboard:
   Shift+F10 / ContextMenu key), positioned inside the viewport.
5. Cell padding control (compact / normal / relaxed) as a table attribute.
6. Spreadsheet paste: pasting TSV or Excel/Google Sheets HTML into a table
   fills cells starting at the caret cell, adding rows/columns as needed.
   Pasting it outside a table creates a new table.
7. Responsive tables: horizontal scroll wrapper on narrow screens without
   changing saved HTML.
8. Every table operation is exactly one undo step.

Tests: grid map with spans; merge/split round-trip; delete row through a
rowspan; TSV paste; undo for each operation.
```

**Verification checklist (Claude):** headless Chrome: merge, then add/delete rows across merged cells; table HTML stays valid (every row has the same column count); paste a Google Sheets HTML sample; undo/redo of each operation.

---

## Phase 5 — Media, uploads and embeds

```text
Goal: real file handling. Replace the simulated upload in ImageModal.

1. Upload adapter option on the editor/toolbar config:
   `upload: (file: File, ctx: { signal: AbortSignal; onProgress(percent) }) => Promise<{ url: string; name?: string; size?: number; mimeType?: string }>`.
   Without an adapter, images keep the current data-URL behavior; file
   attachments are disabled (no fake card).
2. Image and file uploads from the image modal, drag-and-drop and clipboard
   paste all go through the adapter, with a real progress UI (from
   onProgress), cancel (AbortController), retry on failure, and an error
   message.
3. Validation options: `upload.accept` (MIME types/extensions), `upload.maxSize`;
   rejected files show a clear message.
4. Attachment block: stores the real URL, name, size and type; the download
   link uses the URL with the `download` attribute. Replace the current
   href="#" card (keep loading old cards).
5. Image controls: alignment (left/center/right), caption (<figure> +
   <figcaption>), alt text, resize with aspect-ratio lock.
6. Embeds: "Embed" insert item that accepts a YouTube, Vimeo, Loom or Figma
   URL and converts it to the provider's official embed URL; only hosts in the
   sanitizer `embedHosts` allowlist are accepted; iframes stay sandboxed.
7. URL preview card: optional `linkPreview: (url) => Promise<{title, description, image, siteName}>`
   adapter. Ship a server example (Node) that fetches metadata safely:
   only http/https, DNS-resolve and block private/loopback/link-local/metadata
   IPs (SSRF), no redirects to blocked IPs, 5 s timeout, 1 MB size limit,
   HTML-only content types.
8. Examples in docs/: Laravel controller using Storage (local + S3) with
   validation and auth middleware; plain Node/Express + S3 presigned URL.

Tests: adapter success/progress/cancel/retry/validation (mock adapter);
attachment HTML survives the sanitizer; embed URL conversion; SSRF guard
unit tests (private IPv4/IPv6, decimal/hex IPs, redirects).
```

**Verification checklist (Claude):** review the adapter flow and cancel in headless Chrome with a mock server; security review of the SSRF guard and embed conversion; run `php -l` on the Laravel example.

---

## Phase 6 — Content blocks

```text
1. Charts: chart block with an editable dataset (table-like editor for
   labels/values, bar/line/pie types, colors), stored as JSON in a data
   attribute and rendered without external libraries (SVG). Old fixed-data
   charts must still render.
2. Embedded HTML block: users paste custom HTML that renders inside a
   sandboxed iframe (`sandbox=""`: no scripts, no same-origin) using srcdoc
   built from SANITIZED HTML. Stored in a data attribute; the sanitizer must
   allow srcdoc only on this block's iframe after re-sanitizing its content.
   Add security tests.
3. Math: improve the renderer coverage (matrices, \\left/\\right, common
   symbols) or offer an optional lazy KaTeX integration; keep the data-math
   source as the stored truth.
4. Consistent block controls for every custom block (charts, math, panels,
   columns, buttons, FAQ, signature, dividers, HTML block): select, duplicate,
   delete, move up/down, drag handle — one shared BlockControls component,
   not per-block copies. Each action is one undo step.

Tests: chart data round-trip; HTML block cannot run scripts (srcdoc content
sanitized, sandbox empty); duplicate/delete/move for every block type.
```

**Verification checklist (Claude):** confirm in headless Chrome that scripts inside the HTML block never execute; block controls work on each block; old chart HTML still renders.

---

## Phase 7 — HTML source editor

```text
1. "Source" mode: full-document HTML editor (textarea-based with a light
   syntax-highlight overlay, or an optional lazy CodeMirror package), format
   button (pretty-print), and validation markers (unclosed tags, invalid
   nesting, attributes the sanitizer will remove, with a list of what will
   be stripped).
2. Split view: source on one side, live sanitized preview on the other; device
   widths desktop/tablet/mobile (reuse PreviewModal device logic).
3. Applying source back to the editor goes through setContent (sanitized) as
   one undo step; show a diff summary of removed elements before applying.
4. Import .html file, copy HTML, download .html.

Tests: source → editor → source round-trip for every block type; XSS payloads
typed in source mode are removed when applied.
```

**Verification checklist (Claude):** paste payloads from `scripts/security.test.mjs` into source mode in Chrome and apply them; confirm the round-trip.

---

## Phase 8 — Import & export

```text
Create an optional package `@editkit/export` (separate from core, lazy-loaded
heavy deps). Keep package versions in sync (scripts/package-smoke.mjs).

1. Markdown export and import (GFM: headings, lists, task lists, tables,
   code with language, links, images, blockquote). Custom blocks export as
   sanitized HTML in Markdown.
2. Clean semantic HTML export: removes editor-only classes/attributes, with an
   option to inline styles.
3. Email-compatible HTML: table-based layout for columns/buttons, inline
   CSS, no SVG, max-width 600px.
4. Plain text export (structure-aware: list markers, table rows).
5. Versioned JSON export/import (uses Phase 2 setJSON).
6. DOCX export (optional dependency, e.g. `docx`, dynamic import).
7. PDF export via print stylesheet (no heavy dependency) plus an optional
   adapter hook for server-side PDF.
8. Word and Google Docs paste normalization: strip mso-* styles, Google Docs
   <b id="docs-internal-guid"> wrappers, convert their lists and headings.

Tests: golden-file tests per format; Word/Docs paste samples.
```

**Verification checklist (Claude):** open the DOCX output in LibreOffice (headless conversion); validate email HTML structure; check that the core bundle does not grow.

---

## Phase 9 — Comments, mentions, version history

```text
Requires Phase 2 (transactions). No EditKit cloud service — everything works
through adapters supplied by the app.

1. Persistence adapter interface (comments, versions, mentions search) with an
   in-memory/localStorage reference implementation for demos and tests.
2. Inline comments anchored to a selection (wrap in <span data-comment-id>,
   survives editing; anchors removed from clean export). Side panel with
   threads, replies, resolve/reopen, delete, current-user config
   ({ id, name, avatarUrl }).
3. Mentions: "@" opens an async search (`mentions.search(query)`), inserts
   <span data-mention-id> chips (atomic, deletable as one unit).
4. Version history: named snapshots, autosave (debounced, configurable
   interval, only when changed), list, preview (read-only), compare (block-
   level diff with added/removed highlighting), restore (one undo step).
5. Real-time collaboration: NOT in this phase. Only document the extension
   point.

Tests: comment anchors survive typing around them, undo and setContent;
mention chip behavior; autosave timing; restore + undo.
```

**Verification checklist (Claude):** multiple editors on one page don't share state; anchors survive edits; security of mention/comment rendering (names and avatars from the adapter are escaped).

---

## Phase 10 — i18n, accessibility, quality, release

```text
1. Locale system: all UI strings from a typed dictionary
   (`locale: 'en' | 'bn' | custom object`), ship English and Bengali,
   RTL-aware UI for Arabic/Urdu locales.
2. Trusted Types in @editkit/ui: render icons/templates without innerHTML
   strings (DOM nodes or a single sanitized helper) so the full UI works under
   `require-trusted-types-for 'script'; trusted-types dompurify`.
3. Accessibility: WCAG 2.2 AA — focus order, focus trapping in modals,
   roving tabindex in toolbars/menus, visible focus, contrast in both themes,
   screen-reader labels. Add automated checks with axe-core in Playwright.
4. Playwright e2e tests on Chromium, Firefox, WebKit (+ a mobile viewport):
   typing, IME composition (Bengali), paste, tables, slash menu, undo.
5. Benchmarks script: init time, typing latency, 1,000-paragraph document
   edit, memory after 50 create/destroy cycles, bundle sizes. Record the results in
   docs/PERFORMANCE.md.
6. Release workflow (GitHub Actions): on tag v*, run verify, build, publish
   all packages with provenance using an NPM_TOKEN secret. Do not trigger
   it yourself.
7. Migration guide docs/MIGRATING.md for 1.0 → 1.1 (sanitization default,
   new APIs).
```

**Verification checklist (Claude):** run the Playwright suite locally on all 3 browsers; the Trusted Types page test passes with the full UI; review the release workflow (no secrets printed, runs only on tags).

---

## Asking Claude to verify a phase

After a phase is merged into a branch, send Claude:

```text
Phase <N> শেষ হয়েছে, branch: <branch-name>। docs/AI_TASK_PROMPTS.md এর Phase <N> এর
Verification checklist অনুযায়ী পরীক্ষা করো, pnpm verify চালাও, security review করো,
আর কী ঠিক আছে / কী ভুল আছে তার রিপোর্ট দাও।
```
