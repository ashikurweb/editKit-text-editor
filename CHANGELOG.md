# Changelog

All notable changes to EditKit Text Editor (`editkit-text-editor` and the `@editkit/*` packages) are documented here. All packages share one version number.

## 2.0.4 - 2026-12-05

### Changed

- Added a complete `@editkit/export` README covering its conversion functions, options, optional DOCX dependency, PDF adapters, SSR usage, and security guidance.
- Bumped the umbrella package and every `@editkit/*` package to `2.0.4`.

## 2.0.2

### Added

- **RSC-safe `EditKitContent` viewer** exported from `editkit-text-editor/react/viewer` and `@editkit/react/viewer`. It ships with no `'use client'` directive and zero `@editkit/core` runtime JS, pairing cleanly with `editkit-text-editor/content.css` (`@editkit/ui/content.css`) for Next.js Server Components and SSR storefronts.
- **Package smoke coverage** verifying `EditKitContent` ESM/CJS exports and ensuring the viewer bundle stays free of `'use client'`.

### Changed

- **Clipboard:** `EditKitConfig.pasteMode` now supports `keep-formatting` (default) and `plain-text`, allowing applications to disable source HTML, table conversion, and image insertion for plain-text paste workflows.

- **Clipboard:** the core paste flow now removes Word/Google Docs wrapper ids, `Mso*` classes, and proprietary `mso-*` styles before normal paste cleanup, while preserving semantic content.

- **Performance:** `getHTML()` now serializes clean editor content directly and only uses a full clone when transient UI state, highlights, or runtime attributes need to be removed.

- **UI icon rendering is Trusted Types-compatible** for the migrated toolbar, menu, picker, modal and link-popover paths. Internal SVG icons are parsed as inert DOM nodes instead of being assigned through `innerHTML`; a regression test now exercises this under a blocked HTML sink.

- Refined npm package descriptions and keywords across `editkit-text-editor` and `@editkit/*` packages for clearer framework, RSC, security, and feature discoverability.

## 2.0.1

### Added

- **Content stylesheet** for pages that display saved EditKit HTML without the editor: `editkit-text-editor/content.css` (also `editkit-text-editor/content`) and `@editkit/ui/content.css`. It keeps the design tokens and every rule for saved content and drops the editor chrome (toolbar, menus, modals, pickers, resize handles): 67 KB / 10 KB gzip instead of 215 KB / 31 KB. It loads no remote fonts, so displaying content no longer requests Google Fonts.
- `content.css` is generated from `editor.css` by `scripts/build-content-css.mjs` during the `@editkit/ui` build. `scripts/content-css.test.mjs` (part of `pnpm verify`) builds every kind of content through the editor's own commands and fails if any `editor.css` rule matching it is missing from `content.css`, so the two cannot drift.

No existing entry point changed: `editkit-text-editor/styles` and `@editkit/ui/styles` are the same as in 2.0.0.

## 2.0.5 - 2026-12-08

### Changed

- Unified dropdown and picker chrome with the table menu visual system, including the dark gradient surface, border, shadow, typography, spacing, and icon sizing.
- Added `Space before` and `Space after` paragraph-spacing actions beneath the line-height submenu.
- Refined signature modal sizing, input styling, dark surfaces, controls, and canvas layout.
- The collapsible-block toolbar button is now opt-in (`features.collapsible: true`) so the default toolbar stays compact.

## 2.0.3 - 2026-12-05

### Security

- **HTML is now sanitized by default** with a DOMPurify-based EditKit policy. This covers initial `content`, `setContent()`, `value` / `v-model` updates, clipboard paste, drag-and-drop, `insertPanel()` content and undo/redo snapshots. It blocks scripts, event handlers, unsafe URLs (`javascript:`, `data:` documents, SVG data images), CSS `url()` / `expression()`, mutation XSS, DOM clobbering and unsafe SVG. Iframes are kept only from YouTube, Vimeo, Loom and Figma, and always sandboxed.
- New `sanitize` option (`true` | config object | function | `false`), plus `editor.sanitize()`, `sanitizeHTML()`, `createSanitizer()` and `sanitizeStyle()` exports with configurable tag, attribute, URL-scheme, CSS-property and embed-host allowlists.
- HTML dragged into the editor from other pages was previously inserted by the browser without sanitization. It now goes through the same path as paste.
- `insertPanel(type, initialContent)` no longer inserts `initialContent` unsanitized.
- Core editing works on pages that enforce Trusted Types (`trusted-types dompurify`).

### Changed

- **Clipboard:** native HTML tables pasted outside an existing table now retain table structure, spans, nested lists, and inline formatting; plain TSV continues to create a new table.

- **Clipboard:** image files now work when `DataTransfer.items` is empty, and mixed image + HTML/text clipboard payloads retain both the image and the sanitized rich content.

- **Accessibility:** modal dialogs now move focus to the first control, trap Tab navigation, expose their title with `aria-labelledby`, and restore focus to the invoking control when closed.

- **Accessibility:** toolbar dropdown menus now support keyboard opening, ArrowUp/ArrowDown, Home/End navigation, and Escape-to-close with focus returned to the trigger.

- **Accessibility:** the optional editor status bar now exposes polite live updates and is linked to the editor with `aria-describedby`; toolbar toggle and active-menu states are exposed to assistive technology.

- **Accessibility:** toolbar dropdown triggers now expose `aria-haspopup`, `aria-controls`, and `aria-expanded`; dropdown surfaces and direct action buttons receive consistent menu semantics.

- **Accessibility:** color picker tabs, preset swatches, custom picker controls, and hue/saturation sliders now expose accessible names, selected/pressed state, value metadata, and keyboard interaction.

- **Accessibility:** added Playwright + axe automated checks for the playground editor and toolbar, with Chromium installation wired into CI.

- **Internationalization:** added core locale configuration, English/Bengali defaults, custom translation overrides, and the `getLocale()` / `setLocale()` / `t()` API.

- **Internationalization:** color picker and bubble-menu labels now resolve through the editor translation API.

- **Internationalization:** shared modal controls and table alignment/border labels now use locale translations.

- **Internationalization:** link, symbol-picker, and emoji-picker labels and search states now use locale translations.

- **Internationalization:** the main toolbar now resolves its accessible name, text-style, font-size, and font-family labels through the locale API.

- **Internationalization:** remaining toolbar dropdowns and table-picker states now use locale translations.

- **Internationalization:** changing the editor locale now rebuilds the mounted toolbar so labels, picker controls, and status text update immediately.

- **Internationalization:** added `registerLocale()` so applications can register custom locale dictionaries without modifying EditKit packages.

- **Internationalization:** automatic editor direction now uses plaintext bidi isolation, while explicit RTL/LTR block directions remain independent for mixed-direction documents.

- **Collaboration:** the optional Yjs editor binding now applies remote document updates to bound editors without echoing them back into the transport loop, and synchronizes both content and update events from local editors.

- **Collaboration:** `CollaborationPresenceLayer.bind(provider)` now connects remote awareness updates to accessible collaborator markers and returns an unsubscribe function.

- **Collaboration:** added `CommentThreadStore` for defensive, serializable comment-thread add/reply/resolve operations and filtered reads.

- **Persistence:** `AutosaveController.bind(editor)` now schedules debounced saves from editor update and content-set events and returns teardown cleanup.

- **Collaboration:** `OfflineSyncQueue` now serializes concurrent drain attempts so reconnect handlers cannot deliver the same queued update twice.

- **Collaboration:** Yjs now retains per-client document snapshots and deterministically merges disjoint concurrent text/tree edits instead of reducing every concurrent write to a last-writer-wins JSON key.

- **Collaboration:** documented the CRDT state boundary, awareness lifecycle, reconnect persistence recipe, offline queue flow, and the explicit merge boundary for same-span destructive conflicts.

- **Persistence:** `AutosaveController.restore(editor)` now loads a persisted JSON document through the adapter and applies it to the editor when available.

- **Collaboration:** `TrackChangeSet.apply()` now applies accept/reject decisions to targeted JSON text ranges while preserving review status and serializable change metadata.

- **Collaboration:** added comment-anchor remapping helpers for insertions, deletions, and nested reply anchors at the same JSON text path.

- **Collaboration:** editors now expose `getSelection()`, and `YjsCollaborationAdapter.bindPresence()` publishes local selection awareness on selection and document updates with teardown cleanup.

- **Roadmap:** marked P6.4–P6.7 complete after adding tested presence, comment-anchor, review-decision, and version-history contracts.

- **Collaboration:** `OfflineSyncQueue` now supports durable `persist(storage)` and `restore(storage)` adapters for ordered offline updates.

- **Persistence:** autosave now exposes `PersistenceConflictError` and an `onConflict({ local, remote })` resolver, preventing silent last-write-wins overwrites.

- **Collaboration:** Yjs now preserves both overlapping text replacements with a deterministic review separator instead of dropping the losing client’s text.

- **Roadmap:** marked P6.3, P6.8, and P6.9 complete after verifying selection-preserving real-time binding, conflict-aware autosave, and durable offline queue recovery.

- **Internationalization:** the direction toolbar now exposes the active RTL/LTR/automatic state through `aria-current`.

- **Collaboration:** added provider, presence, and session configuration interfaces as the public foundation for CRDT/Yjs adapters; no collaboration runtime is enabled yet.

- **Collaboration:** added optional `@editkit/yjs` with Y.Doc-backed JSON synchronization, encoded update exchange, presence snapshots, and editor binding primitives.

- **Collaboration:** added a bidirectional adapter transport helper for deterministic local/demo synchronization; remote-origin updates do not echo back into the transport loop.

- **Collaboration:** added an accessible `CollaborationPresenceLayer` for remote user labels and selection-positioned presence markers.

- **Collaboration:** added serializable comment-thread/anchor types and Unicode-aware `findMentions()` detection for future inline comment UI and provider adapters.

- **Collaboration:** added a serializable `TrackChangeSet` model for insertion, deletion, and formatting review states with accept/reject operations.

- **Collaboration:** added an isolated `VersionHistory` model for named/timestamped JSON snapshots, inspection, restoration, and removal.

- **Collaboration:** added `PersistenceAdapter` and `AutosaveController` with debouncing, retry, cancellation, flush, and error propagation hooks.

- **Collaboration:** added ordered `OfflineSyncQueue` storage for offline updates, reconnect draining, serialization, and failed-delivery retention.

- **Developer experience:** added `docs/API.md` covering core, UI, framework, locale, collaboration, persistence, and adapter contracts.

- **Developer experience:** added runnable-style extension examples for custom commands, keyboard shortcuts, toolbar items, slash commands, and safe block insertion.

- **Developer experience:** added a manually dispatched, environment-gated npm release workflow with frozen-lockfile verification, package smoke validation, provenance publishing, and maintainer-controlled publish approval.

- **Developer experience:** added a repeatable JSON benchmark runner for large-document initialization, serialization, updates, formatting, and table workloads.

- **Developer experience:** added framework integration examples for React, Next.js, Vue, Nuxt, Svelte, Angular, and browser-hosted Laravel/vanilla usage.

- **Developer experience:** completed the P7 documentation, extension examples, release automation, benchmark runner, and framework integration example set.

- **Roadmap:** completed P5 internationalization, custom dictionary/locale configuration, and RTL/mixed-direction editing coverage.

- `@editkit/core` now depends on `dompurify` (MPL-2.0 OR Apache-2.0).
- **Behavior change:** markup outside the policy (scripts, inline handlers, `position` styles, iframes from other hosts) is removed from loaded content. Pass `sanitize: false` to keep the previous trusted-HTML behavior, or extend the allowlists.
- Paste and drop commit pending typing to history first, so undo removes only the pasted content.

### Added

- `editor.transact(fn)` groups DOM mutations into one undo step and one `update` event; nested calls are merged.
- `editor.chain()` runs commands in a single transaction (`.focus().bold().setLink(...).run()`), and `editor.can()` now reports bold/italic/link/list/heading availability.
- `editor.setJSON()` imports version 1/2 documents with validation and normalization; invalid input emits `contentError`. `getJSON()` now emits version 2 documents covering links, images, panels, task items and tables.
- `setTextDirection('ltr' | 'rtl' | 'auto')` command plus a `direction` config option and an opt-in toolbar direction dropdown (feature flag `direction`, default off).
- Typed `transaction`, `historyChange` and `contentError` events in `EditKitEvents`.

### Changed

- **Backward text selections are preserved** when inline formatting and style commands rebuild the DOM range.
- **Caret position is preserved** when `setContent()` replaces HTML, including updates that change inline DOM structure; this also benefits controlled framework updates.
- Undo and redo now restore the selection that existed before and after each transaction, including backward ranges and collapsed carets.
- Vue `modelValue` synchronization now defers external updates during IME composition and the `useEditKitEditor()` composable watches controlled value changes.
- List conversion now restores selections across multi-block and nested list structure changes; link, list, and table-cell formatting preserve backward ranges.
- Formatting, link and `insertHTML` commands were rewritten with DOM/Range operations; no core command uses `document.execCommand` anymore. Emoji, symbol and file/signature inserts go through new transactional DOM commands.
- Core command logic moved into small command, history and JSON modules without changing the public editor API.

### Added (Phase 3 — everyday editing)

- Slash-command menu (`/`), with searchable, keyboard-navigable built-in items and a new `defineSlashCommands()` extension hook.
- Find & replace dialog (Ctrl/Cmd+F / Ctrl/Cmd+H) with case/whole-word options, match counter, navigation and single-undo replace-all; matches are highlighted with the CSS Custom Highlight API when available.
- `editor.getStats()` (English/Bengali/Arabic/CJK via `Intl.Segmenter`) and an opt-in `statusBar` toolbar flag.
- Full-screen mode (Ctrl/Cmd+Shift+F, Escape to exit) and a keyboard-shortcut dialog (Ctrl/Cmd+/).
- Markdown shortcuts for headings/lists/quotes/code/rules and inline bold/italic/code/strike; undo reverts to the typed characters.
- Code-block language selector, copy button and a minimal highlighter loaded from a separate lazy chunk (`lazy-highlight.js`).
- Table-of-contents blocks with stable, de-duplicated heading ids and collapsible `<details>/<summary>` blocks.

### Added (Phase 4 — advanced tables)

- Span-aware table grid map with rectangular multi-cell selection (drag, Shift+Click, Shift+Arrow) that is excluded from saved HTML.
- Merge/split cells, duplicate row/column, clear cells and compact/normal/relaxed cell padding commands; right-click and Shift+F10 context menu with all table actions.
- TSV and spreadsheet-HTML paste fill cells from the caret, add rows/columns as needed and create a table when pasted outside one.
- Responsive horizontal scrolling for wide tables on narrow screens without changing saved HTML.

### Added (Phase 5 — media and files)

- `upload` adapter on `EditKitConfig` with `accept`/`maxSize`, real progress, AbortController cancellation, retry and validation; clipboard/drop images and image-modal uploads use it, with the old data-URL behavior as a fallback.
- File attachment cards now store URL, name, size and MIME type and use a real `download` link; legacy `href="#"` cards remain loadable.
- Image controls: default aspect-ratio-locked resizing, transactional alignment and `<figure>/<figcaption>` captions.
- Embed insert modal converting YouTube/Vimeo/Loom/Figma URLs to official sandboxed embed URLs.
- `linkPreview` adapter, preview cards, and an SSRF-safe Node metadata example with DNS/IP, decimal/hex IP, redirect, timeout and 1 MB guards. Laravel and Express/S3 upload examples are in `docs/examples/`.

### Added (Phase 6 — content blocks)

- Chart blocks now store an editable dataset (`data-chart-data`) and render bar/line/pie charts as SVG without external libraries; legacy fixed-data chart HTML still renders.
- Embedded HTML blocks keep sanitized markup in `data-html`, render it in a transient iframe with an empty `sandbox`, and never persist `srcdoc`.
- Math rendering covers matrices and `\left`/`\right` delimiters in both the modal preview and stored blocks; `data-math` remains the source of truth.
- One shared transient BlockControls component provides select, duplicate, delete, move and drag reordering for every custom block, with each action in a single transaction.

### Added (Phase 7 — HTML source editor)

- Source mode with light syntax overlay, format button, unclosed-tag/attribute validation and a list of markup that sanitization will remove.
- Split view with a live sanitized preview and desktop/tablet/mobile widths; import `.html`, copy and download controls.
- Applying source uses `setContent` inside one transaction and reports removed elements before the change.

### Added (Phase 8 — import & export)

- New optional `@editkit/export` package: GFM Markdown import/export, clean semantic HTML, email-compatible table layout, structure-aware plain text, versioned JSON helpers, DOCX export (optional dynamic `docx` dependency), PDF print/adapter helpers and Word/Google Docs paste normalization.
- Golden tests cover every format; the core bundle is unchanged because all heavy paths stay in the optional package.

## 1.0.9 — 2026-08-29

- Maintenance release.

## 1.0.8 — 2026-08-28

- Light theme support for more editor UI components.
- Table resize handles are marked transient and excluded from saved HTML, JSON and undo history.

## 1.0.7 — 2026-08-28

- Responsive document preview modal with device switcher, print and copy.
- Refreshed editor UI design tokens, font support and component styling.
- Pasted content: colors and table dimensions are normalized.
- Table floating menu: visibility clipping and scroll-aware positioning.
- ESM/CommonJS export compatibility, `use client` directive for React, and improved UI resource cleanup.

## 1.0.6 — 2026-08-27

- Panels/callouts and an insert-elements menu in the toolbar.
- Divider, decorative divider, crop, signature and math modals.
- Section headings, pull quotes, button blocks, FAQ blocks, multi-column layouts, hero banners and feature rows.
- Table cell background, border, alignment and striping tools.
- Bubble menu alignment dropdown and font size controls; improved image floating menu with ALT text.
- Updated color picker.

## 1.0.0 – 1.0.5 — 2026-08-25

- First public releases: core editor engine, UI toolbar, and React, Vue and Svelte integrations.
- Configurable toolbar feature flags and undo/redo state.
- Package READMEs, MIT license and npm metadata.
