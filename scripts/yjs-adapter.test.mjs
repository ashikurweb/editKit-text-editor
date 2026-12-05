import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from '../packages/yjs/node_modules/yjs/dist/yjs.mjs';

const { YjsCollaborationAdapter } = await import('../packages/yjs/dist/index.js');

test('Yjs adapter exchanges document updates and preserves JSON', () => {
  const first = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'first' });
  const second = new YjsCollaborationAdapter({ doc: new Y.Doc(), clientId: 'second' });
  first.connect();
  second.connect();

  const updates = [];
  first.onRemoteUpdate(update => updates.push(update));
  second.onRemoteUpdate(update => first.applyLocalUpdate(update));

  const document = { type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'shared' }] }] };
  first.setDocument(document);
  assert.equal(updates.length, 1);
  second.applyLocalUpdate(updates[0]);
  assert.deepEqual(second.getDocument(), document);
});

test('Yjs adapter publishes presence snapshots', () => {
  const adapter = new YjsCollaborationAdapter({ clientId: 'presence-client' });
  let received = [];
  adapter.onPresence(presence => { received = presence; });
  adapter.setPresence([{ clientId: 'presence-client', name: 'Ashik', color: '#06f' }]);
  assert.deepEqual(received, [{ clientId: 'presence-client', name: 'Ashik', color: '#06f' }]);
  assert.deepEqual(adapter.getPresence(), received);
});
