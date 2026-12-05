// Phase 2 engine regressions: transactions, command chains, JSON documents,
// direction and typed history events. Runs against built packages in jsdom.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
const { document } = window;
Object.assign(globalThis, {
  window,
  document,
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

const { EditKitEditor, registerLocale, CommentThreadStore, createCommentThread, findMentions, remapCommentAnchor, remapCommentThreads, TrackChangeSet, VersionHistory, AutosaveController, PersistenceConflictError, OfflineSyncQueue } = await import('../packages/core/dist/index.js');

function createEditor(content = '<p>alpha</p>', config = {}) {
  const editor = new EditKitEditor({ content, ...config });
  window.document.body.appendChild(editor.root);
  return editor;
}

function selectContents(editor, element) {
  if (!editor.isFocused) editor.contentEl.focus();
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function selectBackward(node, start, end) {
  node.parentElement.closest('[contenteditable]')?.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.setBaseAndExtent(node, end, node, start);
}

function pasteText(editor, value) {
  const event = new window.Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      items: [],
      files: [],
      getData(type) { return type === 'text/plain' ? value : ''; },
    },
  });
  editor.contentEl.dispatchEvent(event);
}

function pasteHTML(editor, html, text = '') {
  const event = new window.Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      items: [],
      files: [],
      getData(type) { return type === 'text/html' ? html : text; },
    },
  });
  editor.contentEl.dispatchEvent(event);
}

test('backward selections remain backward through inline formatting', () => {
  const editor = createEditor('<p>backward text</p>');
  const text = editor.contentEl.querySelector('p').firstChild;
  selectBackward(text, 2, 10);

  editor.commands.bold();

  const selection = window.getSelection();
  assert.equal(editor.getHTML().includes('<strong>ckward t</strong>'), true);
  assert.equal(selection.anchorNode.nodeType, Node.ELEMENT_NODE);
  assert.equal(selection.focusNode.nodeType, Node.ELEMENT_NODE);
  assert.ok(selection.anchorOffset > selection.focusOffset, 'selection should remain backward');
  assert.equal(selection.toString(), 'ckward t');
  assert.equal(selection.anchorNode, editor.contentEl.querySelector('p'));
  assert.equal(selection.focusNode, editor.contentEl.querySelector('p'));
  editor.destroy();
});

test('locale API resolves Bengali defaults and instance overrides', () => {
  const editor = createEditor('<p>বাংলা</p>', { locale: 'bn-BD' });
  assert.equal(editor.getLocale(), 'bn-BD');
  assert.equal(editor.t('editor.label'), 'রিচ টেক্সট এডিটর');
  assert.equal(editor.contentEl.getAttribute('aria-label'), 'রিচ টেক্সট এডিটর');

  let changedLocale = '';
  editor.on('localeChange', ({ locale }) => { changedLocale = locale; });
  editor.setLocale('en', { 'editor.label': 'Document editor' });
  assert.equal(changedLocale, 'en');
  assert.equal(editor.t('editor.label'), 'Document editor');
  assert.equal(editor.t('missing.key', 'Fallback'), 'Fallback');
  editor.destroy();
});

test('registered locales extend the built-in dictionary', () => {
  registerLocale('fr', { 'editor.label': 'Éditeur de texte', 'editor.close': 'Fermer' });
  const editor = createEditor('<p>bonjour</p>', { locale: 'fr-FR' });
  assert.equal(editor.t('editor.label'), 'Éditeur de texte');
  assert.equal(editor.t('editor.close'), 'Fermer');
  assert.equal(editor.t('editor.words'), 'words');
  editor.destroy();
});

test('comment threads preserve anchors and detect unique mentions', () => {
  assert.deepEqual(findMentions('Please review @ashik and @নূর, then ping @ashik.'), ['ashik', 'নূর']);
  const thread = createCommentThread({
    id: 'comment-1', authorId: 'author-1', body: 'Review this @ashik',
    createdAt: '2026-12-05T00:00:00.000Z', resolved: false,
    anchor: { path: [0, 0], from: 0, to: 6 },
  });
  assert.deepEqual(thread.mentions, ['@ashik']);
  assert.deepEqual(thread.replies, []);
  assert.deepEqual(thread.anchor, { path: [0, 0], from: 0, to: 6 });
});

test('comment thread store supports replies, resolution, and defensive reads', () => {
  const store = new CommentThreadStore();
  const thread = createCommentThread({ id: 'comment-store-1', authorId: 'author-1', body: 'Review', createdAt: '2026-12-05T00:00:00.000Z', resolved: false, anchor: { path: [0], from: 0, to: 6 } });
  store.add(thread);
  thread.anchor.path[0] = 99;
  assert.deepEqual(store.get('comment-store-1')?.anchor.path, [0]);
  store.reply('comment-store-1', { id: 'reply-1', authorId: 'author-2', body: 'Done', createdAt: '2026-12-05T00:00:01.000Z', resolved: false, anchor: { path: [0], from: 0, to: 0 } });
  assert.equal(store.list({ resolved: false })[0].replies.length, 1);
  assert.equal(store.resolve('comment-store-1').resolved, true);
  assert.equal(store.list({ resolved: false }).length, 0);
});

test('comment anchors remap across insertions, deletions, and nested replies', () => {
  const anchor = { path: [0, 0], from: 5, to: 10 };
  assert.deepEqual(remapCommentAnchor(anchor, { path: [0, 0], from: 0, to: 0, insertedLength: 2 }), { path: [0, 0], from: 7, to: 12 });
  assert.deepEqual(remapCommentAnchor(anchor, { path: [0, 0], from: 6, to: 9, insertedLength: 1 }), { path: [0, 0], from: 5, to: 8 });
  const thread = createCommentThread({ id: 'remap-1', authorId: 'a', body: 'body', createdAt: '2026-12-05T00:00:00.000Z', resolved: false, anchor, replies: [{ id: 'reply', authorId: 'b', body: 'reply', createdAt: '2026-12-05T00:00:01.000Z', resolved: false, anchor }] });
  const remapped = remapCommentThreads([thread], { path: [0, 0], from: 0, to: 0, insertedLength: 3 });
  assert.deepEqual(remapped[0].anchor, { path: [0, 0], from: 8, to: 13 });
  assert.deepEqual(remapped[0].replies[0].anchor, { path: [0, 0], from: 8, to: 13 });
});

test('track changes support pending, accept, reject, and serialization', () => {
  const changes = new TrackChangeSet();
  changes.add({ id: 'change-1', kind: 'insert', authorId: 'author-1', createdAt: '2026-12-05T00:00:00.000Z', range: { path: [0, 0], from: 0, to: 5 }, after: 'Hello' });
  changes.add({ id: 'change-2', kind: 'delete', authorId: 'author-2', createdAt: '2026-12-05T00:00:01.000Z', range: { path: [0, 0], from: 5, to: 10 }, before: ' world' });
  assert.equal(changes.list('pending').length, 2);
  assert.equal(changes.accept('change-1').status, 'accepted');
  assert.equal(changes.reject('change-2').status, 'rejected');
  assert.deepEqual(changes.toJSON().map(change => change.status), ['accepted', 'rejected']);
  assert.throws(() => changes.accept('missing'), /Unknown track change/);
});

test('track change decisions apply insertion and deletion review to JSON', () => {
  const changes = new TrackChangeSet();
  const document = { type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }] };
  changes.add({ id: 'delete-1', kind: 'delete', authorId: 'author-1', createdAt: '2026-12-05T00:00:00.000Z', range: { path: [0, 0], from: 5, to: 11 }, before: ' world' });
  assert.equal(changes.apply(document, 'delete-1', 'accept').content[0].content[0].text, 'Hello');
  assert.equal(changes.get('delete-1').status, 'accepted');

  const insertion = new TrackChangeSet();
  insertion.add({ id: 'insert-1', kind: 'insert', authorId: 'author-2', createdAt: '2026-12-05T00:00:00.000Z', range: { path: [0, 0], from: 5, to: 11 }, after: ' world' });
  assert.equal(insertion.apply(document, 'insert-1', 'reject').content[0].content[0].text, 'Hello');
  assert.equal(insertion.get('insert-1').status, 'rejected');
});

test('version history creates, lists, restores, and isolates document snapshots', () => {
  const history = new VersionHistory();
  const document = { type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }] };
  history.create(document, { id: 'v1', label: 'Initial', createdAt: '2026-12-05T00:00:00.000Z' });
  document.content[0].content[0].text = 'mutated';
  assert.equal(history.restore('v1').content[0].content[0].text, 'first');
  assert.equal(history.list()[0].label, 'Initial');
  assert.equal(history.remove('v1'), true);
  assert.throws(() => history.restore('v1'), /Unknown document version/);
});

test('autosave debounces, retries, flushes, and can be cancelled', async () => {
  const saves = [];
  let attempts = 0;
  const adapter = {
    async load() { return null; },
    async save(document) {
      attempts++;
      if (attempts === 1) throw new Error('temporary failure');
      saves.push(document);
    },
  };
  const autosave = new AutosaveController(adapter, { delay: 5, retries: 1 });
  const document = { type: 'doc', version: 2, content: [] };
  autosave.schedule(document);
  autosave.schedule({ ...document, content: [{ type: 'paragraph' }] });
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal(saves.length, 1);
  assert.equal(attempts, 2);
  const cancelled = new AutosaveController(adapter, { delay: 5 });
  cancelled.schedule(document);
  cancelled.cancel();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(saves.length, 1);
  autosave.dispose();
  cancelled.dispose();
});

test('autosave binds to editor updates and can be unbound', async () => {
  const editor = createEditor('<p>before</p>');
  const saved = [];
  const autosave = new AutosaveController({ load: async () => null, save: async document => saved.push(document) }, { delay: 5 });
  const stop = autosave.bind(editor);
  editor.setContent('<p>bound</p>');
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal(saved.at(-1).content[0].content[0].text, 'bound');
  stop();
  editor.setContent('<p>not saved</p>');
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal(saved.length, 1);
  autosave.dispose();
  editor.destroy();
});

test('autosave restores a persisted document into an editor', async () => {
  const persisted = { type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'persisted' }] }] };
  const editor = createEditor('<p>empty</p>');
  const autosave = new AutosaveController({ load: async () => persisted, save: async () => {} });
  assert.equal(await autosave.restore(editor), true);
  assert.match(editor.getHTML(), /persisted/);
  autosave.dispose();
  editor.destroy();
});

test('autosave delegates persistence conflicts to a resolver before retrying', async () => {
  const local = { type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'local' }] }] };
  const remote = { type: 'doc', version: 2, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'remote' }] }] };
  const saved = [];
  let attempts = 0;
  const autosave = new AutosaveController({ load: async () => remote, save: async document => {
    attempts++;
    if (attempts === 1) throw new PersistenceConflictError(remote);
    saved.push(document);
  } }, { delay: 1, retries: 1, onConflict: ({ local: candidate, remote: current }) => ({
    ...current,
    content: [{ type: 'paragraph', content: [{ type: 'text', text: `${current.content[0].content[0].text} + ${candidate.content[0].content[0].text}` }] }],
  }) });
  autosave.schedule(local);
  await new Promise(resolve => setTimeout(resolve, 10));
  await autosave.flush();
  assert.equal(attempts, 2);
  assert.equal(saved[0].content[0].content[0].text, 'remote + local');
  autosave.dispose();
});

test('offline sync queue preserves order and retains failed updates', async () => {
  const queue = new OfflineSyncQueue({ idFactory: (() => { let n = 0; return () => `u-${++n}`; })(), now: () => '2026-12-05T00:00:00.000Z' });
  queue.enqueue('first');
  queue.enqueue(new Uint8Array([2]));
  const delivered = [];
  await assert.rejects(queue.drain(async update => {
    delivered.push(update.id);
    if (update.id === 'u-2') throw new Error('offline');
  }), /offline/);
  assert.deepEqual(delivered, ['u-1', 'u-2']);
  assert.deepEqual(queue.list().map(update => update.id), ['u-2']);
  assert.equal(await queue.drain(async update => delivered.push(update.id)), 1);
  assert.equal(queue.size(), 0);
});

test('offline sync queue prevents concurrent drains from duplicating sends', async () => {
  const queue = new OfflineSyncQueue({ idFactory: (() => { let n = 0; return () => `parallel-${++n}`; })() });
  queue.enqueue('one');
  queue.enqueue('two');
  const sent = [];
  const send = async update => {
    sent.push(update.id);
    await new Promise(resolve => setTimeout(resolve, 2));
  };
  const [first, second] = await Promise.all([queue.drain(send), queue.drain(send)]);
  assert.equal(first, 2);
  assert.equal(second, 2);
  assert.deepEqual(sent, ['parallel-1', 'parallel-2']);
  assert.equal(queue.size(), 0);
});

test('offline sync queue persists and restores ordered updates', async () => {
  const stored = [];
  const storage = {
    load: async () => stored.map(update => ({ ...update })),
    save: async updates => { stored.splice(0, stored.length, ...updates); },
  };
  const source = new OfflineSyncQueue({ idFactory: (() => { let n = 0; return () => `stored-${++n}`; })(), now: () => '2026-12-05T00:00:00.000Z' });
  source.enqueue('first');
  source.enqueue(new Uint8Array([2]));
  await source.persist(storage);
  const restored = new OfflineSyncQueue();
  assert.equal(await restored.restore(storage), 2);
  assert.deepEqual(restored.list(), source.list());
});

test('getHTML avoids cloning a clean document', () => {
  const editor = createEditor('<p>clean document</p>');
  const originalCloneNode = window.Node.prototype.cloneNode;
  let cloneCount = 0;
  window.Node.prototype.cloneNode = function (...args) {
    cloneCount++;
    return originalCloneNode.apply(this, args);
  };

  try {
    assert.equal(editor.getHTML(), '<p>clean document</p>');
    assert.equal(editor.getHTML(), '<p>clean document</p>');
    assert.equal(cloneCount, 0);
  } finally {
    window.Node.prototype.cloneNode = originalCloneNode;
    editor.destroy();
  }
});

test('backward selection replacement and paste replace the selected text', () => {
  const replacement = createEditor('<p>replace this text</p>');
  const replacementText = replacement.contentEl.querySelector('p').firstChild;
  selectBackward(replacementText, 0, 7);
  replacement.commands.insertText('new');
  assert.equal(replacement.contentEl.textContent, 'new this text');
  replacement.destroy();

  const pasted = createEditor('<p>paste this text</p>');
  const pastedText = pasted.contentEl.querySelector('p').firstChild;
  selectBackward(pastedText, 0, 5);
  pasteText(pasted, 'new');
  assert.equal(pasted.contentEl.textContent, 'new this text');
  pasted.destroy();
});

test('Word and Google Docs paste artifacts are normalized in the editor flow', () => {
  const editor = createEditor('<p>start</p>');
  const target = editor.contentEl.querySelector('p').firstChild;
  const range = document.createRange();
  range.setStart(target, target.textContent.length);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  pasteHTML(editor, '<p id="docs-internal-guid-123" class="MsoNormal"><span style="mso-bidi-font-weight:normal;font-weight:bold"> pasted</span></p>');

  const html = editor.getHTML();
  assert.equal(html.includes('docs-internal-guid'), false);
  assert.equal(html.includes('MsoNormal'), false);
  assert.equal(html.includes('mso-'), false);
  assert.equal(html.includes('pasted'), true);
  editor.destroy();
});

test('plain-text paste mode ignores source HTML and table conversion', () => {
  const editor = createEditor('<p>start</p>', { pasteMode: 'plain-text' });
  const target = editor.contentEl.querySelector('p').firstChild;
  const range = document.createRange();
  range.setStart(target, target.textContent.length);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  pasteHTML(editor, '<p><strong>formatted</strong></p><table><tr><td>cell</td></tr></table>', 'plain\ntext');

  assert.equal(editor.getHTML().includes('<strong>'), false);
  assert.equal(editor.getHTML().includes('<table'), false);
  assert.equal(editor.contentEl.textContent.includes('plain'), true);
  assert.equal(editor.contentEl.textContent.includes('text'), true);
  editor.destroy();
});

test('rich HTML table paste preserves spans and nested list formatting', () => {
  const editor = createEditor('<p>before</p>');
  const target = editor.contentEl.querySelector('p').firstChild;
  const range = document.createRange();
  range.setStart(target, target.textContent.length);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  pasteHTML(editor, '<table><tbody><tr><th colspan="2"><strong>Heading</strong></th></tr><tr><td><ul><li>Nested item</li></ul></td><td rowspan="1">Value</td></tr></tbody></table>', 'Heading\tValue\nNested item\tValue');

  const table = editor.contentEl.querySelector('table');
  assert.ok(table, 'rich HTML table should be inserted');
  assert.equal(table.querySelector('th')?.getAttribute('colspan'), '2');
  assert.ok(table.querySelector('strong'));
  assert.ok(table.querySelector('ul li'));
  editor.destroy();
});

test('mixed clipboard content keeps the image and rich HTML payload', async () => {
  const editor = createEditor('<p>before</p>');
  const file = new window.File(['image-bytes'], 'pasted.png', { type: 'image/png' });
  const event = new window.Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      items: [{ type: 'image/png', getAsFile: () => file }],
      files: [file],
      getData(type) {
        return type === 'text/html' ? '<p><strong>Copied text</strong></p><img src="cid:clipboard-image">' : 'Copied text';
      },
    },
  });
  editor.contentEl.dispatchEvent(event);
  await new Promise(resolve => setTimeout(resolve, 25));

  assert.equal(editor.contentEl.querySelectorAll('img').length, 1);
  assert.equal(editor.contentEl.querySelector('strong')?.textContent, 'Copied text');
  editor.destroy();
});

test('backward selection keyboard formatting keeps the selection direction', () => {
  const editor = createEditor('<p>shortcut text</p>');
  const text = editor.contentEl.querySelector('p').firstChild;
  selectBackward(text, 0, 8);
  editor.contentEl.dispatchEvent(new window.KeyboardEvent('keydown', {
    key: 'b', ctrlKey: true, bubbles: true, cancelable: true,
  }));

  const selection = window.getSelection();
  assert.ok(selection.anchorOffset > selection.focusOffset, 'shortcut should preserve backward selection');
  assert.equal(editor.getHTML().includes('<strong>shortcut</strong>'), true);
  editor.destroy();
});

test('setContent preserves the caret when the document structure is unchanged', () => {
  const editor = createEditor('<p>caret position</p>');
  const text = editor.contentEl.querySelector('p').firstChild;
  editor.contentEl.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  const range = document.createRange();
  range.setStart(text, 5);
  range.collapse(true);
  selection.addRange(range);

  editor.setContent('<p>caret update</p>', false);

  const restored = window.getSelection();
  assert.equal(restored.anchorNode.nodeType, Node.TEXT_NODE);
  assert.equal(restored.anchorNode.textContent, 'caret update');
  assert.equal(restored.anchorOffset, 5);
  assert.equal(restored.focusOffset, 5);
  editor.destroy();
});

test('setContent preserves the logical caret when inline structure changes', () => {
  const editor = createEditor('<p>caret position</p>');
  const text = editor.contentEl.querySelector('p').firstChild;
  editor.contentEl.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  const range = document.createRange();
  range.setStart(text, 5);
  range.collapse(true);
  selection.addRange(range);

  editor.setContent('<p><strong>caret update</strong></p>', false);

  const restored = window.getSelection();
  assert.equal(restored.anchorNode.nodeType, Node.TEXT_NODE);
  assert.equal(restored.anchorNode.textContent, 'caret update');
  assert.equal(restored.anchorOffset, 5);
  editor.destroy();
});

test('undo and redo restore backward selection direction', () => {
  const editor = createEditor('<p>history text</p>');
  const text = editor.contentEl.querySelector('p').firstChild;
  selectBackward(text, 1, 8);
  editor.commands.bold();

  editor.commands.undo();

  let selection = window.getSelection();
  assert.equal(selection.toString(), 'istory ');
  assert.ok(selection.anchorOffset > selection.focusOffset, 'undo should restore backward selection');

  editor.commands.redo();

  selection = window.getSelection();
  assert.equal(selection.toString(), 'istory ');
  assert.ok(selection.anchorOffset > selection.focusOffset, 'redo should restore backward selection');
  editor.destroy();
});

test('undo and redo restore a collapsed caret', () => {
  const editor = createEditor('<p>caret history</p>');
  const text = editor.contentEl.querySelector('p').firstChild;
  editor.contentEl.focus();
  const selection = window.getSelection();
  const range = document.createRange();
  range.setStart(text, 5);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);

  editor.commands.insertText(' updated');
  editor.commands.undo();

  let restored = window.getSelection();
  assert.equal(restored.isCollapsed, true);
  assert.equal(restored.anchorOffset, 5);
  assert.equal(restored.focusOffset, 5);

  editor.commands.redo();
  restored = window.getSelection();
  assert.equal(restored.isCollapsed, true);
  assert.equal(restored.anchorOffset, 13);
  editor.destroy();
});

test('nested formatting toggles only the selected nested mark', () => {
  const editor = createEditor('<p><strong>bold <em>nested</em></strong> tail</p>');
  const nested = editor.contentEl.querySelector('em').firstChild;
  editor.contentEl.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  const range = document.createRange();
  range.selectNodeContents(nested.parentElement);
  selection.addRange(range);

  editor.commands.italic();

  assert.equal(editor.getHTML(), '<p><strong>bold nested</strong> tail</p>');
  assert.equal(selection.toString(), 'nested');
  editor.destroy();
});

test('formatting a backward selection across blocks preserves content and direction', () => {
  const editor = createEditor('<p>first block</p><p>second block</p>');
  const first = editor.contentEl.querySelectorAll('p')[0].firstChild;
  const second = editor.contentEl.querySelectorAll('p')[1].firstChild;
  editor.contentEl.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.setBaseAndExtent(second, 6, first, 2);

  editor.commands.bold();

  assert.equal(editor.getHTML(), '<p>fi<strong>rst block</strong></p><p><strong>second</strong> block</p>');
  assert.equal(selection.toString(), 'rst blocksecond');
  assert.equal(selection.anchorNode, editor.contentEl.querySelectorAll('p')[1]);
  assert.equal(selection.focusNode, editor.contentEl.querySelectorAll('p')[0]);
  assert.ok(selection.anchorOffset > selection.focusOffset, 'cross-block selection should remain backward');
  editor.destroy();
});

test('link formatting preserves a backward selection', () => {
  const editor = createEditor('<p>link selection</p>');
  const text = editor.contentEl.querySelector('p').firstChild;
  editor.contentEl.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.setBaseAndExtent(text, 12, text, 1);

  editor.commands.setLink({ url: 'https://example.com' });

  assert.equal(editor.getHTML(), '<p>l<a href="https://example.com">ink selecti</a>on</p>');
  assert.equal(selection.toString(), 'ink selecti');
  assert.ok(selection.anchorOffset > selection.focusOffset, 'link selection should remain backward');
  editor.destroy();
});

test('list formatting preserves a backward multi-block selection', () => {
  const editor = createEditor('<p>first item</p><p>second item</p>');
  const paragraphs = editor.contentEl.querySelectorAll('p');
  editor.contentEl.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.setBaseAndExtent(paragraphs[1].firstChild, 6, paragraphs[0].firstChild, 2);

  editor.commands.bulletList();

  assert.equal(editor.getHTML(), '<ul><li>first item</li><li>second item</li></ul>');
  assert.equal(editor.contentEl.querySelectorAll('ul > li').length, 2);
  assert.equal(selection.toString(), 'rst itemsecond');
  assert.ok(selection.anchorOffset > selection.focusOffset, 'list conversion should preserve backward selection');
  editor.destroy();
});

test('inline formatting preserves a backward selection across table cells', () => {
  const editor = createEditor('<table><tbody><tr><td>first</td><td>second</td></tr></tbody></table>');
  const cells = editor.contentEl.querySelectorAll('td');
  const first = cells[0].firstChild;
  const second = cells[1].firstChild;
  editor.contentEl.focus();
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.setBaseAndExtent(second, 4, first, 1);

  editor.commands.bold();

  assert.equal(editor.getHTML(), '<table><tbody><tr><td>f<strong>irst</strong></td><td><strong>seco</strong>nd</td></tr></tbody></table>');
  assert.equal(selection.toString(), 'irstseco');
  assert.ok(selection.anchorNode !== selection.focusNode || selection.anchorOffset > selection.focusOffset);
  editor.destroy();
});

test('transact groups several mutations into one undo step', () => {
  const editor = createEditor();
  const paragraph = editor.contentEl.querySelector('p');

  editor.transact(() => {
    paragraph.textContent = 'beta';
    editor.transact(() => {
      paragraph.textContent = 'gamma';
    });
  });

  assert.ok(editor.getHTML().includes('gamma'));
  editor.commands.undo();
  assert.ok(editor.getHTML().includes('alpha'), `expected original content, got ${editor.getHTML()}`);
  editor.commands.redo();
  assert.ok(editor.getHTML().includes('gamma'), `expected redo of grouped mutation, got ${editor.getHTML()}`);
  editor.destroy();
});

test('chain runs commands as a single undoable step', () => {
  const editor = createEditor();
  selectContents(editor, editor.contentEl.querySelector('p'));

  const ran = editor.chain().bold().run();
  assert.equal(ran, true);
  assert.ok(editor.getHTML().includes('<strong>alpha</strong>'), `expected bold text, got ${editor.getHTML()}`);

  editor.commands.undo();
  assert.equal(editor.getHTML().includes('<strong>'), false, 'chain should undo in one step');
  editor.destroy();
});

test('can() reports selection-dependent commands', () => {
  const editor = createEditor();
  const can = editor.can();
  assert.equal(can.unlink(), false);
  selectContents(editor, editor.contentEl.querySelector('p'));
  assert.equal(can.bold(), true);
  assert.equal(can.heading(), true);
  assert.equal(can.link(), true);
  editor.destroy();
});

test('getJSON/setJSON round-trips a version 2 document', () => {
  const source = createEditor('<p>Hello <strong>world</strong></p><p><a href="https://example.com">Link</a></p>');
  const doc = source.getJSON();
  assert.equal(doc.type, 'doc');
  assert.equal(doc.version, 2);

  const target = createEditor('<p>placeholder</p>');
  target.setJSON(doc);
  const roundTrip = target.getJSON();
  assert.deepEqual(roundTrip, doc);
  assert.ok(target.getHTML().includes('https://example.com'));
  source.destroy();
  target.destroy();
});

test('setJSON normalizes legacy documents and rejects invalid input', () => {
  const editor = createEditor('<p>x</p>');
  editor.setJSON({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'legacy' }] }],
  });
  assert.ok(editor.getHTML().includes('legacy'));

  let message = '';
  editor.on('contentError', event => {
    message = event.message;
  });
  editor.setJSON({ type: 'paragraph' });
  assert.ok(message.length > 0, 'invalid JSON should emit contentError');
  editor.destroy();
});

test('setJSON round-trips documents with links, tables, panels and custom blocks', () => {
  const richHTML = [
    '<p>bangla</p>',
    '<h2>heading</h2>',
    '<ul class="editkit-task-list"><li class="editkit-task-item editkit-task-done">done</li></ul>',
    '<table class="editkit-table"><thead><tr><th>H</th></tr></thead><tbody><tr><td>C</td></tr></tbody></table>',
    '<figure class="editkit-image"><img src="https://example.com/a.png" alt="A"></figure>',
    '<div class="editkit-panel editkit-panel--info"><div class="editkit-panel-body"><p>Panel</p></div></div>',
    '<div class="editkit-custom-widget" data-editkit-block="htmlBlock" data-html="&lt;p&gt;raw&lt;/p&gt;"></div>',
    '<p><a href="https://example.com">Link</a></p>',
  ].join('');
  const source = createEditor(richHTML);
  const doc = source.getJSON();

  const target = createEditor('<p>placeholder</p>');
  let error = '';
  target.on('contentError', event => {
    error = event.message;
  });
  target.setJSON(doc);

  assert.equal(error, '');
  assert.deepEqual(target.getJSON(), doc);
  assert.ok(target.getHTML().includes('editkit-panel--info'));
  assert.ok(target.getHTML().includes('<table'));
  source.destroy();
  target.destroy();
});

test('Bengali and Arabic text survives formatting and undo/redo', () => {
  const editor = createEditor('<p>বাংলা مرحبا</p>');
  const paragraph = editor.contentEl.querySelector('p');
  selectContents(editor, paragraph);

  editor.commands.bold();
  assert.equal(paragraph.textContent, 'বাংলা مرحبا');
  assert.ok(editor.getHTML().includes('<strong>বাংলা مرحبا</strong>'));

  editor.commands.undo();
  assert.equal(editor.getHTML().includes('<strong>'), false);
  assert.ok(editor.getHTML().includes('বাংলা مرحبا'));
  editor.commands.redo();
  assert.ok(editor.getHTML().includes('<strong>বাংলা مرحبا</strong>'));
  editor.destroy();
});

test('setTextDirection applies dir and emits historyChange', () => {
  const editor = createEditor();
  selectContents(editor, editor.contentEl.querySelector('p'));
  let historyEvents = 0;
  editor.on('historyChange', () => {
    historyEvents++;
  });

  editor.commands.setTextDirection('rtl');
  assert.equal(editor.contentEl.querySelector('p').getAttribute('dir'), 'rtl');
  assert.ok(historyEvents > 0, 'historyChange should fire when a step is saved');

  editor.commands.setTextDirection('auto');
  assert.equal(editor.contentEl.querySelector('p').hasAttribute('dir'), false);
  editor.destroy();
});

test('mixed-direction blocks preserve explicit directions and automatic editor direction', () => {
  const editor = createEditor('<p>English עברית</p><p>বাংলা العربية</p>', { direction: 'auto' });
  assert.equal(editor.contentEl.getAttribute('dir'), 'auto');

  const paragraphs = editor.contentEl.querySelectorAll('p');
  const firstText = paragraphs[0].firstChild;
  const range = document.createRange();
  range.setStart(firstText, 0);
  range.setEnd(firstText, firstText.textContent.length);
  const selection = window.getSelection();
  editor.contentEl.focus();
  selection.removeAllRanges();
  selection.addRange(range);
  editor.commands.setTextDirection('rtl');
  assert.equal(paragraphs[0].getAttribute('dir'), 'rtl');
  assert.equal(paragraphs[1].hasAttribute('dir'), false);
  editor.destroy();
});
