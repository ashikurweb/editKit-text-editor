# Collaboration architecture

EditKit collaboration is transport-neutral. The editor remains responsible for
selection, transactions, HTML/JSON validation, and sanitization; a collaboration
provider is responsible for shared document state and update transport.

## State boundaries

- `@editkit/core` exposes `CollaborationProvider`, presence records, comment
  threads, review changes, versions, autosave, and offline queue contracts.
- `@editkit/yjs` owns a `Y.Doc`. Its shared state contains a base document and
  per-client snapshots. The materialized editor JSON is derived from those
  snapshots, so independent concurrent text/tree changes can be merged without
  overwriting the other client.
- Encoded Yjs updates are transport payloads. EditKit does not open sockets;
  applications may use WebSocket, WebRTC, IndexedDB, or a server relay.
- Presence is awareness data, not document data. It may contain client id,
  display name, color, selection, and application metadata. It must be expired
  by the transport when a client disconnects.

## Update lifecycle

1. A local editor transaction emits an update and the provider records a client
   snapshot.
2. The application transports the provider's encoded update.
3. The receiving provider applies the update, materializes a converged document,
   and notifies its bound editor.
4. Remote application is guarded from being echoed back into the transport.
5. An offline application can retain encoded updates in `OfflineSyncQueue`,
   persist them through its storage adapter, and drain them in order after
   reconnect; concurrent drain calls share one pass.

## Persistence and recovery

Yjs updates can be persisted with `Y.encodeStateAsUpdate(doc)` and restored with
`Y.applyUpdate(doc, update)`. Application-level document persistence should also
store comment, review, version, and presence metadata through their respective
contracts. Autosave is debounced and retrying, but conflict resolution remains
the provider's responsibility.

## Current merge boundary

Disjoint edits to the same JSON tree, append-only text edits, and overlapping
text replacements are merged deterministically. For an overlapping replacement
where no semantic winner exists, both changed segments are preserved with a
` / ` ` separator so an application can review the result instead of silently
losing one user's content.
