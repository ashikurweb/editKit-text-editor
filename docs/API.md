# EditKit API reference

This page documents the stable public contracts exposed by EditKit 2.0.3. All browser UI mounting must happen in a client/browser lifecycle; the core and framework entry points remain importable by SSR builds.

## Core editor

```ts
import { createEditor, EditKitEditor } from '@editkit/core';

const editor = createEditor({
  content: '<p>Hello</p>',
  sanitize: true,
  locale: 'en',
});

editor.setContent('<p>Updated</p>');
editor.getHTML();
editor.getJSON();
editor.setJSON(document);
editor.destroy();
```

Important public groups include `editor.commands` (formatting, lists, tables, links, direction and insertion), `editor.chain()` for one transaction, `editor.transact(fn)` for grouped changes, `editor.can()` for capability checks, and `editor.on(event, callback)` for typed lifecycle events.

## Locale and translations

`locale` accepts `en`, `bn`, regional tags such as `bn-BD`, or a registered custom locale. `translations` overrides keys for one editor instance. `editor.t(key, fallback?)` resolves a string, `getLocale()` reads the active locale, and `setLocale(locale, dictionary?)` emits `localeChange`.

```ts
import { registerLocale } from '@editkit/core';

registerLocale('fr', { 'editor.label': 'Éditeur de texte' });
editor.setLocale('fr');
```

## Collaboration and persistence

`@editkit/yjs` is optional and has no network dependency. `YjsCollaborationAdapter` owns a `Y.Doc`; an application or websocket provider transports encoded Yjs updates. It keeps a base document plus per-client snapshots, allowing deterministic merges for disjoint concurrent text/tree edits while preserving the legacy raw `json` key. `bindPresence(editor, user)` publishes the editor's serializable selection and returns cleanup. `connectYjsAdapters()` is an in-memory/demo transport.

The state boundary, reconnect recipe, awareness lifecycle, and merge limitations are documented in [`docs/COLLABORATION.md`](./COLLABORATION.md).

Core collaboration contracts include `CollaborationProvider`, `CollaborationPresence`, `CommentThread`, `CommentThreadStore`, `TrackChangeSet`, and `VersionHistory`. `CommentThreadStore` provides immutable `add()`, `reply()`, `resolve()`, `get()`, and filtered `list()` operations for application comment UIs. `remapCommentAnchor()` and `remapCommentThreads()` preserve comment offsets after text edits. `TrackChangeSet.apply(document, id, 'accept' | 'reject')` applies insertion/deletion review decisions to a JSON snapshot and updates the change status.

```ts
const history = new VersionHistory();
const version = history.create(editor.getJSON(), { label: 'Before review' });
editor.setJSON(history.restore(version.id));
```

`AutosaveController` accepts a `PersistenceAdapter` and provides debounced `schedule()`, `bind(editor)`, `restore(editor)`, `flush()`, `cancel()`, and `dispose()`. `bind(editor)` listens to editor updates and returns cleanup; `restore(editor)` loads and applies a persisted document when available. A persistence backend can throw `PersistenceConflictError(remote)`; `onConflict({ local, remote })` may return a resolved document for retry, while an unhandled conflict fails safely. `OfflineSyncQueue` retains ordered updates until an application transport successfully delivers them; concurrent `drain()` calls share one ordered delivery pass, while `restore(storage)` and `persist(storage)` support durable queue adapters.

## UI package

`@editkit/ui` exports `createToolbar`, `EditKitToolbar`, `BubbleMenu`, table/image menus, dialogs, pickers, `CollaborationPresenceLayer`, and block helpers. UI constructors accept an `EditKitEditor`; call `mount()` where applicable and always call `destroy()` during teardown. A presence layer can subscribe directly to a provider with `layer.bind(provider)` and should retain/call the returned cleanup function when the collaboration session ends.

## Framework integrations

| Integration | Entry point | SSR guidance |
| :--- | :--- | :--- |
| React / Next.js | `editkit-text-editor/react` | Mount in a client component; use the viewer entry for RSC |
| Vue / Nuxt | `editkit-text-editor/vue` | Mount in `onMounted`; use controlled `modelValue` carefully during IME |
| Svelte / SvelteKit | `editkit-text-editor/svelte` | Initialize on the client |
| Vanilla / Angular / Laravel | `editkit-text-editor` | Mount after the host element exists |

All framework adapters expose controlled content integration and cleanup. See the root README for complete setup examples and `docs/PUBLISHING.md` for release validation.
