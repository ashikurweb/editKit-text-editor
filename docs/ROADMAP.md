# EditKit Modernization Roadmap

Repository audit and implementation checklist for bringing EditKit to production-grade, non-AI feature parity with modern hosted editors. AI features are out of scope.

Status legend: ✅ works · 🧪 implemented and covered by automated tests · ⚠️ incomplete or needs rework · ❌ missing

Last audit: 2026-11-30.

## Architecture summary

| Area | Finding |
| :--- | :--- |
| Packages | `@editkit/core` (engine), `@editkit/ui` (toolbar, menus, modals, CSS), `@editkit/react`, `@editkit/vue`, `@editkit/svelte`, umbrella `editkit-text-editor`. Turborepo + tsup, ESM + CJS. |
| Document model | The DOM is the source of truth (`contenteditable`). `getJSON()` derives a JSON tree; there is no JSON import and no schema validation. |
| History | Snapshot-based: full `innerHTML` per step (debounced 300 ms for typing). Simple and reliable, but memory/CPU grows with document size. |
| Commands | Imperative `editor.commands.*`; no chaining, no `can()` per command beyond undo/redo/table. |
| Deprecated APIs | `document.execCommand` used in 9 places (inline formatting, `insertText`, `createLink`, `unlink`, `removeFormat`, two `insertHTML` block inserts). |
| Extensions | `Extension` class: commands, keyboard shortcuts, toolbar items, lifecycle hooks. |
| Tests | `node --test` + jsdom: dropdown transitions, content hydration, security regression suite, package smoke test. CI runs `pnpm verify`. No cross-browser, e2e or accessibility tests yet. |

## Phase 1 — Security (done)

| Item | Status |
| :--- | :--- |
| DOMPurify-based sanitizer, secure by default | 🧪 |
| Sanitize initial content, `setContent`, framework value sync | 🧪 |
| Sanitize clipboard paste | 🧪 |
| Sanitize drag-and-drop (previously inserted by the browser unsanitized) | 🧪 |
| Re-sanitize undo/redo snapshots | 🧪 |
| `insertPanel` initial content sanitized | 🧪 |
| File attachment card: file name XSS fixed | 🧪 |
| Tag / attribute / URL-scheme / CSS-property / embed-host allowlists | 🧪 |
| mXSS, DOM clobbering, SVG vectors, `data:` URL restrictions | 🧪 |
| Iframes limited to trusted hosts and sandboxed | 🧪 |
| Trusted Types: core content + editing commands | 🧪 (verified in headless Chrome with enforced CSP) |
| Trusted Types: `@editkit/ui` icon rendering | ❌ UI still assigns HTML strings |
| Server-side sanitization guide (Node/jsdom, Laravel) | ✅ README |
| HTML source editor sanitization | ❌ (source editor does not exist yet, Phase 3) |

## Phase 2 — Editor engine reliability

| Item | Status |
| :--- | :--- |
| Transaction API (single undo step for programmatic changes) | ✅ |
| History grouping beyond typing debounce; selection restore audit | ⚠️ grouping ✅; full selection audit still open |
| Paste/drop commit pending typing before inserting | ✅ |
| Replace `execCommand` for formatting, links, `insertHTML` | ✅ |
| JSON import (`setJSON`) with versioned schema + validation/normalization | ✅ |
| RTL / `dir` handling, Bengali & Arabic input, IME edge cases | ✅ `dir` config/command + opt-in toolbar dropdown; IME composition respected |
| Command chaining and per-command `can()` | ✅ |
| Typed event map for all lifecycle events | ✅ (`transaction`, `historyChange`, `contentError` added) |

## Phase 3 — Advanced HTML editing

HTML source editor ✅ (light syntax overlay, pretty-print, validation and stripped-attribute list), split view with desktop/tablet/mobile widths ✅, import/copy/download ✅, applying source goes through `setContent` as one undo step ✅. Sandboxed HTML canvas blocks are covered by the Phase 6 embedded HTML block ✅.

## Phase 4 — Tables

| Item | Status |
| :--- | :--- |
| Insert/delete rows & columns, header row/column toggles | ✅ |
| Cell background, borders, alignment, striping, full width, column width | ✅ |
| Column/row resize handles, floating table menu | ✅ |
| Tab navigation between cells | ✅ |
| Merge/split cells, multi-cell selection | ✅ drag/Shift+Arrow/Shift+Click selection, span-aware grid map |
| Duplicate row/column, right-click context menu | ✅ keyboard Shift+F10 / ContextMenu too |
| Spreadsheet (Excel/Sheets) clipboard paste | ✅ TSV and HTML table paste fill cells from the caret, creating a table outside tables |
| Cell padding control | ✅ compact/normal/relaxed via `data-padding` |

## Phase 5 — Editing experience

Slash-command menu ✅, find & replace ✅, word/character count ✅ (`editor.getStats()`, opt-in status bar), full-screen mode ✅, keyboard-shortcut dialog ✅, Markdown shortcuts ✅, table of contents ✅, collapsible `<details>` blocks ✅, code blocks ✅ (language selector, copy button, lazy built-in highlighting). Still open: block drag handles, block duplicate/move, configurable toolbar modes (sticky ✅ / floating / inline). Task lists ✅, nested lists via indent ✅. These prompt-Phase-3 features live under this ROADMAP section.

## Phase 6 — Media & files

| Item | Status |
| :--- | :--- |
| Image insert, crop, resize, alt text, floating menu | ✅ |
| Upload adapter (async, progress, cancel, retry) | ❌ current "upload" is a simulated progress bar that inserts data URLs |
| File attachment blocks | ✅ stores URL/name/size/type with real `download` link (legacy cards still render) |
| Embeds (YouTube, Vimeo, Loom, Figma) ✅ insert modal converts URLs to official sandboxed embed URLs |
| URL preview cards (with SSRF-safe server endpoint) ✅ adapter + Node example with DNS/IP/redirect guards (`docs/examples/`) |
| Size/type validation, Laravel/S3 examples | ❌ |

## Phase 7 — Content blocks

Callouts ✅, dividers ✅, columns ✅, buttons/CTA ✅, FAQ ✅, section headings ✅, pull quotes ✅, signature ✅, math ✅ (matrices and \left/\right added), charts ✅ (editable dataset, SVG bar/line/pie, legacy markup still renders), embedded HTML blocks ✅ (sanitized srcdoc in an empty-sandbox iframe). Cross-cutting: shared block controls ✅ select/duplicate/delete/move/drag for every custom block.

## Phase 8 — Import & export

Optional `@editkit/export` package: Markdown import/export ✅, clean semantic HTML ✅, email-compatible HTML ✅, structure-aware plain text ✅, JSON export/import ✅ (via Phase 2 `setJSON`), DOCX export ✅ (optional dynamic `docx` dependency), PDF via print stylesheet/adapter ✅, Word/Google Docs paste normalization ✅. Core bundle remains unchanged.

## Phase 9 — Collaboration

Comments, mentions, version history, autosave, persistence adapters, real-time collaboration — ❌ (requires Phase 2 transactions first). The `comment` and `versionHistory` toolbar flags are reserved and render nothing.

## Phase 10 — DX, i18n, a11y, performance, release

| Item | Status |
| :--- | :--- |
| Multiple instances without shared state | ✅ (per-instance listeners; Toast is a shared singleton ⚠️) |
| Locale / translations | ❌ UI strings are English literals |
| WCAG 2.2 AA audit, keyboard navigation of all menus | ⚠️ |
| Cross-browser (Chromium, Firefox, WebKit) and e2e tests | ❌ |
| Benchmarks (init, typing latency, large docs, memory, bundle) | ⚠️ bundle size measured: core 16 KB gz + DOMPurify 12 KB gz |
| CI | ✅ `pnpm verify` on push/PR |
| npm release workflow | ❌ manual (`docs/PUBLISHING.md`) |
