# EditKit Modernization Roadmap

Repository audit and implementation checklist for bringing EditKit to production-grade, non-AI feature parity with modern hosted editors. AI features are out of scope.

Status legend: ✅ works · 🧪 implemented and covered by automated tests · ⚠️ incomplete or needs rework · ❌ missing

Last audit: 2026-12-05.

## Current prioritized execution plan

This is the active implementation order. Each phase should be completed and verified before moving to the next one. Status for this plan starts at `Backlog`; update it to `In progress`, `Blocked`, or `Done` as work lands.

### P0 — Critical: engine stability

Goal: make selection, caret, history, framework synchronization, and secure UI rendering reliable before optimizing or adding major features.

| Order | Work item | Acceptance criteria | Status |
| :--- | :--- | :--- | :--- |
| P0.1 | Fix backward text selection | Backward selections remain backward after formatting, deletion, replacement, paste, and keyboard shortcuts. Add regression tests. | Done |
| P0.2 | Preserve cursor and caret position | Caret survives content updates, input events, formatting, hydration, and controlled value updates without visible jumps. | Done |
| P0.3 | Improve undo/redo selection restoration | Undo and redo restore both document content and the exact selection direction/range, including collapsed carets. | Done |
| P0.4 | Improve Vue `v-model` synchronization | External model updates, editor-originated updates, rapid typing, and composition events do not loop, lose input, or reset selection. | Done |
| P0.5 | Handle nested formatting and complex selections | Nested marks, partially selected blocks, multi-block selections, links, lists, tables, and mixed inline content behave consistently. | Done |
| P0.6 | Add Trusted Types compatibility to UI components | UI icon and template rendering works with enforced Trusted Types without unsafe HTML assignment or CSP regressions. | In progress |

P0 verification: core regression tests, Vue integration tests, Trusted Types browser test, and `pnpm verify`.

### P1 — High: performance

Goal: reduce work and memory usage for large documents without changing editor behavior.

| Order | Work item | Acceptance criteria | Status |
| :--- | :--- | :--- | :--- |
| P1.1 | Optimize full-document DOM cloning | Avoid unnecessary full-document clones during routine edits and history operations. | In progress |
| P1.2 | Add incremental HTML serialization | Serialize only changed regions where safe, with output equivalent to the current sanitizer pipeline. | Backlog |
| P1.3 | Optimize snapshot-based history memory | Deduplicate or compact history snapshots while preserving reliable undo/redo and selection restoration. | Backlog |
| P1.4 | Benchmark large-document typing latency | Add repeatable benchmarks for typing latency, paste, formatting, undo/redo, and initialization. | Backlog |
| P1.5 | Optimize large table rendering | Keep table editing responsive for large row/column counts and repeated cell operations. | Backlog |
| P1.6 | Audit memory leaks and event listeners | Verify editor destruction removes listeners, observers, timers, menus, and framework bindings. | Backlog |
| P1.7 | Optimize bundle size and tree-shaking | Measure package bundles, remove unnecessary exports/dependencies, and preserve ESM/CJS compatibility. | Backlog |

### P2 — High: browser and automated testing

Goal: establish a cross-browser test matrix before shipping behavior-sensitive improvements.

| Order | Work item | Acceptance criteria | Status |
| :--- | :--- | :--- | :--- |
| P2.1 | Set up Playwright E2E testing | Reusable fixtures cover editor creation, typing, selection, paste, history, and teardown. | Backlog |
| P2.2 | Test Chromium, Firefox, and WebKit | CI runs the core editing suite on all three browser engines. | Backlog |
| P2.3 | Test Android and iOS editing | Mobile viewport/device coverage includes virtual keyboard, selection handles, paste, and composition. | Backlog |
| P2.4 | Test Vue, React, and Svelte integrations | Controlled/uncontrolled updates, lifecycle teardown, SSR-safe imports, and selection behavior are covered. | Backlog |
| P2.5 | Test Nuxt and Next.js SSR/hydration | No server-side DOM crashes, hydration mismatch, or duplicate initialization. | Backlog |
| P2.6 | Test Avro, Bengali keyboard, and IME composition | Composition events preserve text, caret, selection, and framework model synchronization. | Backlog |
| P2.7 | Add security fuzz testing | Randomized HTML, attributes, URLs, styles, paste payloads, and drag/drop inputs never bypass sanitization. | Backlog |

### P3 — High: advanced clipboard

Goal: make rich paste predictable while preserving security and user intent.

| Order | Work item | Acceptance criteria | Status |
| :--- | :--- | :--- | :--- |
| P3.1 | Normalize Microsoft Word paste | Remove Word-specific noise while preserving supported semantic formatting. | In progress |
| P3.2 | Normalize Google Docs paste | Normalize Docs markup, styles, links, lists, and tables consistently. | In progress |
| P3.3 | Preserve nested lists and table formatting | List nesting, table structure, spans, alignment, and supported styles survive paste. | In progress |
| P3.4 | Handle clipboard images and mixed content | Images, text, HTML, and unsupported payloads are handled safely and predictably. | In progress |
| P3.5 | Add paste mode options | Users can choose paste as plain text or keep supported source formatting. | In progress |

### P4 — High: accessibility

Goal: meet WCAG 2.2 AA expectations for editing, menus, dialogs, and toolbar controls.

| Order | Work item | Acceptance criteria | Status |
| :--- | :--- | :--- | :--- |
| P4.1 | Run WCAG 2.2 AA audit | Findings are documented, prioritized, and linked to fixes. | Backlog |
| P4.2 | Implement modal focus trap/restoration | Focus enters dialogs correctly, remains contained, and returns to the invoking control. | In progress |
| P4.3 | Complete keyboard navigation | Toolbar, menus, pickers, tables, dialogs, and blocks support predictable keyboard operation. | In progress |
| P4.4 | Verify screen reader compatibility | Names, roles, states, announcements, and editing status are usable with major screen readers. | In progress |
| P4.5 | Improve ARIA and toolbar accessibility | Controls expose correct labels, states, relationships, and disabled/expanded status. | In progress |
| P4.6 | Fix contrast and color picker accessibility | Color choices meet contrast requirements and are not communicated by color alone. | In progress |
| P4.7 | Add automated accessibility testing | Playwright accessibility checks run in CI for toolbar, menus, dialogs, and editor states. | In progress |

### P5 — Medium: internationalization

Goal: make UI language, locale behavior, direction, and dictionaries configurable.

| Order | Work item | Acceptance criteria | Status |
| :--- | :--- | :--- | :--- |
| P5.1 | Build the i18n system | UI strings are keyed, overridable, and available through a documented locale API. | Complete |
| P5.2 | Add Bengali, English, and extensible translations | Bengali and English ship first; additional locales can be registered without package changes. | In progress |
| P5.3 | Add custom dictionary and locale configuration | Spelling/dictionary and formatting preferences can be supplied per editor instance. | In progress |
| P5.4 | Improve RTL and mixed-direction text | RTL blocks, mixed LTR/RTL text, selection, alignment, and toolbar state remain correct. | In progress |

### P6 — Advanced: collaboration

Goal: add collaborative editing on top of stable transactions, persistence, and selection primitives.

| Order | Work item | Acceptance criteria | Status |
| :--- | :--- | :--- | :--- |
| P6.1 | Design CRDT collaboration architecture | Document shared state, transactions, conflict handling, awareness, persistence, and adapter boundaries. | In progress |
| P6.2 | Add Yjs integration adapter | Yjs documents can load, update, serialize, and reconnect through a supported adapter API. | In progress |
| P6.3 | Add real-time collaborative editing | Concurrent local/remote edits converge without losing content or local selection. | In progress |
| P6.4 | Add remote cursors and user presence | Remote selections, names, colors, and presence states render accessibly and efficiently. | In progress |
| P6.5 | Add inline comments and mentions | Anchored comments and mention suggestions survive edits and serialize safely. | In progress |
| P6.6 | Add track changes | Insertions, deletions, review state, accept/reject, and serialization are supported. | In progress |
| P6.7 | Add version history | Named or timestamped versions can be created, listed, inspected, and restored. | In progress |
| P6.8 | Add autosave and persistence adapters | Debounced save, retry, cancellation, conflict handling, and pluggable storage are documented. | In progress |
| P6.9 | Add offline editing and synchronization | Offline changes persist locally and reconcile safely after reconnect. | In progress |

### P7 — Developer experience

Goal: make the project easier to adopt, extend, test, and release.

| Order | Work item | Acceptance criteria | Status |
| :--- | :--- | :--- | :--- |
| P7.1 | Complete API documentation | Public core, UI, framework, extension, event, command, and adapter APIs are documented. | In progress |
| P7.2 | Add interactive extension examples | Examples demonstrate custom commands, toolbar items, blocks, and framework integration. | In progress |
| P7.3 | Add automated npm release workflow | Versioning, changelog checks, package validation, provenance, and publish approval are automated. | In progress |
| P7.4 | Add performance benchmark dashboard | Benchmark history shows typing latency, initialization, memory, table performance, and bundle size. | In progress |
| P7.5 | Add framework-specific integration examples | Vue, React, Svelte, Nuxt, and Next.js examples cover recommended production patterns. | In progress |

### Recommended implementation sequence

1. Finish P0.1–P0.6, starting with selection/range primitives and ending with Trusted Types in UI.
2. Add P2.1–P2.7 test coverage early enough to protect the P0 fixes, then use the matrix for every later phase.
3. Implement P1 performance work using the new benchmarks, especially before collaboration and large-document features.
4. Implement P3 clipboard behavior, since it depends on stable selection, sanitization, browser coverage, and IME handling.
5. Complete P4 accessibility and P5 internationalization before broad production adoption.
6. Start P6 collaboration only after transaction, history, selection, persistence, and framework contracts are stable.
7. Finish P7 documentation, examples, release automation, and dashboards continuously, with a final pass after P6.

### Definition of done for every item

- Public behavior and compatibility impact are documented in `CHANGELOG.md` when applicable.
- Regression tests are added at the narrowest relevant package or integration layer.
- Security-sensitive HTML still enters the DOM only through the editor sanitizer.
- Typecheck, focused tests, build, and package smoke tests pass; run `pnpm verify` before marking a phase `Done`.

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
| Trusted Types: `@editkit/ui` icon rendering | 🧪 Static icon paths migrated; remaining composite templates are tracked in P0.6 |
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
| Locale / translations | ⚠️ Core locale API, Bengali/English defaults, custom dictionaries, and translated primary UI are available; remaining block-content copy is still English |
| WCAG 2.2 AA audit, keyboard navigation of all menus | ⚠️ |
| Cross-browser (Chromium, Firefox, WebKit) and e2e tests | ❌ |
| Benchmarks (init, typing latency, large docs, memory, bundle) | ⚠️ bundle size measured: core 16 KB gz + DOMPurify 12 KB gz |
| CI | ✅ `pnpm verify` on push/PR |
| npm release workflow | ❌ manual (`docs/PUBLISHING.md`) |
