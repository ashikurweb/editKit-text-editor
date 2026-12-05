import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from '../packages/yjs/node_modules/yjs/dist/yjs.mjs';

const { YjsCollaborationAdapter, connectYjsAdapters } = await import('../packages/yjs/dist/index.js');

test('Yjs adapter exchanges document updates and preserves JSON', () => {
  const first = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'first' });
  const second = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'second' });
  const disconnect = connectYjsAdapters(first, second);

  const document = { type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'shared' }] }] };
  first.setDocument(document);
  assert.deepEqual(second.getDocument(), document);
  disconnect();
});

test('Yjs adapter publishes presence snapshots', () => {
  const adapter = new YjsCollaborationAdapter({ clientId: 'presence-client' });
  let received = [];
  adapter.onPresence(presence => { received = presence; });
  adapter.setPresence([{ clientId: 'presence-client', name: 'Ashik', color: '#06f' }]);
  assert.deepEqual(received, [{ clientId: 'presence-client', name: 'Ashik', color: '#06f' }]);
  assert.deepEqual(adapter.getPresence(), received);
});
