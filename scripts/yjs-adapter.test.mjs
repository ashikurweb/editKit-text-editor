import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from '../packages/yjs/node_modules/yjs/dist/yjs.mjs';
import { JSDOM } from 'jsdom';

const { YjsCollaborationAdapter, connectYjsAdapters } = await import('../packages/yjs/dist/index.js');
const { window } = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  NodeFilter: window.NodeFilter,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  FileReader: window.FileReader,
  requestAnimationFrame: callback => setTimeout(callback, 0),
  cancelAnimationFrame: clearTimeout,
});
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.document.execCommand ??= () => false;
const { EditKitEditor } = await import('../packages/core/dist/index.js');

test('Yjs adapter exchanges document updates and preserves JSON', () => {
  const first = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'first' });
  const second = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'second' });
  const disconnect = connectYjsAdapters(first, second);

  const document = { type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'shared' }] }] };
  first.setDocument(document);
  assert.deepEqual(second.getDocument(), document);
  disconnect();
});

test('Yjs adapter state can be persisted and restored into a new document', () => {
  const source = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'persisted' });
  source.setDocument({ type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'restored' }] }] });
  const persisted = Y.encodeStateAsUpdate(source.doc);
  const restored = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'restored' });
  Y.applyUpdate(restored.doc, persisted);
  assert.equal(restored.getDocument().content[0].content[0].text, 'restored');
});

test('Yjs adapter publishes presence snapshots', () => {
  const adapter = new YjsCollaborationAdapter({ clientId: 'presence-client' });
  let received = [];
  adapter.onPresence(presence => { received = presence; });
  adapter.setPresence([{ clientId: 'presence-client', name: 'Ashik', color: '#06f' }]);
  assert.deepEqual(received, [{ clientId: 'presence-client', name: 'Ashik', color: '#06f' }]);
  assert.deepEqual(adapter.getPresence(), received);
});

test('Yjs adapter binds editor selection to local presence', () => {
  const editor = new EditKitEditor({ content: '<p>Presence</p>' });
  const adapter = new YjsCollaborationAdapter({ clientId: 'local-user' });
  let snapshot = [];
  adapter.onPresence(presence => { snapshot = presence; });
  const stop = adapter.bindPresence(editor, { name: 'Local User', color: '#06f' });
  assert.equal(snapshot[0].clientId, 'local-user');
  assert.equal(snapshot[0].name, 'Local User');
  assert.ok('selection' in snapshot[0]);
  stop();
  assert.deepEqual(adapter.getPresence(), []);
  editor.destroy();
});

test('Yjs adapter binding synchronizes editor instances', () => {
  const firstEditor = new EditKitEditor({ content: '<p>first</p>' });
  const secondEditor = new EditKitEditor({ content: '<p>second</p>' });
  const first = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'first' });
  const second = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'second' });
  const disconnect = connectYjsAdapters(first, second);
  const stopFirst = first.bind(firstEditor);
  const stopSecond = second.bind(secondEditor);

  const secondText = secondEditor.contentEl.querySelector('p').firstChild;
  const localRange = document.createRange();
  localRange.setStart(secondText, 2);
  localRange.setEnd(secondText, 2);
  const localSelection = window.getSelection();
  localSelection.removeAllRanges();
  localSelection.addRange(localRange);
  const beforeRemoteSelection = secondEditor.getSelection();
  firstEditor.setJSON({ type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'shared from first' }] }] });
  assert.match(secondEditor.getHTML(), /shared from first/);
  assert.equal(secondEditor.getSelection()?.anchorTextOffset, beforeRemoteSelection?.anchorTextOffset);

  stopFirst();
  stopSecond();
  disconnect();
  firstEditor.destroy();
  secondEditor.destroy();
});

test('Yjs adapter merges concurrent disjoint text edits', () => {
  const first = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'first' });
  const second = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'second' });
  first.connect();
  second.connect();
  let initialUpdate;
  first.onRemoteUpdate(update => { initialUpdate = update; });
  const initial = { type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'base' }] }] };
  first.setDocument(initial);
  second.applyLocalUpdate(initialUpdate);

  let firstUpdate;
  let secondUpdate;
  first.onRemoteUpdate(update => { firstUpdate = update; });
  second.onRemoteUpdate(update => { secondUpdate = update; });
  first.setDocument({ type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'base A' }] }] });
  second.setDocument({ type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'base B' }] }] });
  first.applyLocalUpdate(secondUpdate);
  second.applyLocalUpdate(firstUpdate);

  assert.equal(first.getDocument().content[0].content[0].text, 'base A B');
  assert.deepEqual(second.getDocument(), first.getDocument());
});

test('Yjs adapter preserves both overlapping text replacements deterministically', () => {
  const first = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'first' });
  const second = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'second' });
  first.connect();
  second.connect();
  let initialUpdate;
  first.onRemoteUpdate(update => { initialUpdate = update; });
  first.setDocument({ type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello world' }] }] });
  second.applyLocalUpdate(initialUpdate);
  let firstUpdate;
  let secondUpdate;
  first.onRemoteUpdate(update => { firstUpdate = update; });
  second.onRemoteUpdate(update => { secondUpdate = update; });
  first.setDocument({ type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello brave world' }] }] });
  second.setDocument({ type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello kind world' }] }] });
  first.applyLocalUpdate(secondUpdate);
  second.applyLocalUpdate(firstUpdate);
  assert.equal(first.getDocument().content[0].content[0].text, 'hello brave / kind world');
  assert.deepEqual(second.getDocument(), first.getDocument());
});
