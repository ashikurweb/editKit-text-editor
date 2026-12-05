// Security regression tests for EditKit HTML sanitization.
// Runs against the built @editkit/core package in a jsdom window.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
const { window } = dom;
Object.assign(globalThis, {
  window,
  document: window.document,
  Node: window.Node,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  DocumentFragment: window.DocumentFragment,
  FileReader: window.FileReader,
  requestAnimationFrame: (callback) => setTimeout(callback, 0),
  cancelAnimationFrame: clearTimeout,
});
window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.document.execCommand ??= () => false;

const { EditKitEditor, sanitizeHTML, createSanitizer, sanitizeStyle } = await import('../packages/core/dist/index.js');

const DANGEROUS_TAGS = new Set(['SCRIPT', 'STYLE', 'OBJECT', 'EMBED', 'BASE', 'LINK', 'META', 'FORM', 'BUTTON', 'TEXTAREA', 'SELECT', 'TEMPLATE', 'NOSCRIPT', 'MATH', 'FOREIGNOBJECT', 'USE', 'ANIMATE', 'SET', 'FRAME', 'FRAMESET', 'APPLET']);
const URL_ATTRS = ['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'background', 'cite'];

/** Parse output in an inert template and assert no executable or dangerous markup survived. */
function assertSafe(html, label) {
  const template = window.document.createElement('template');
  template.innerHTML = html;
  const all = template.content.querySelectorAll('*');
  for (const el of all) {
    assert.ok(!DANGEROUS_TAGS.has(el.tagName.toUpperCase()), `${label}: dangerous <${el.tagName}> survived in ${html}`);
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      assert.ok(!name.startsWith('on'), `${label}: event handler ${name} survived in ${html}`);
      assert.ok(!['srcdoc', 'srcset', 'formaction', 'name'].includes(name), `${label}: ${name} survived in ${html}`);
      // DOMPurify neutralizes `is` by emptying it (removing it would make serializers re-emit the original value).
      if (name === 'is') assert.equal(attr.value, '', `${label}: non-empty is="${attr.value}" survived`);
      if (URL_ATTRS.includes(name)) {
        const value = attr.value.replace(/[\u0000- \u007f-\u009f]/g, '').toLowerCase();
        assert.ok(!/^(javascript|vbscript|livescript|file):/.test(value), `${label}: unsafe URL ${attr.value}`);
        if (value.startsWith('data:')) {
          assert.match(value, /^data:image\/(png|jpe?g|gif|webp|avif);base64,/, `${label}: unsafe data URL ${attr.value}`);
        }
      }
      if (name === 'style') {
        assert.doesNotMatch(attr.value, /url\s*\(|expression|javascript:|-moz-binding|behavior|@import|\\/i, `${label}: unsafe CSS ${attr.value}`);
      }
    }
    if (el.tagName === 'IFRAME') {
      assert.match(el.getAttribute('src') || '', /^https:\/\/(www\.youtube\.com|www\.youtube-nocookie\.com|player\.vimeo\.com|www\.loom\.com|www\.figma\.com|embed\.figma\.com)\//, `${label}: untrusted iframe ${el.outerHTML}`);
      assert.ok(el.hasAttribute('sandbox'), `${label}: iframe is not sandboxed`);
    }
  }
  return template.content;
}

const XSS_VECTORS = [
  '<script>alert(1)</script><p>ok</p>',
  '<img src=x onerror=alert(1)>',
  '<IMG SRC="javascript:alert(1)">',
  '<a href="javascript:alert(1)">x</a>',
  '<a href="  JaVaScRiPt:alert(1)">x</a>',
  '<a href="java&#x09;script:alert(1)">x</a>',
  '<a href="&#106;avascript:alert(1)">x</a>',
  '<a href="vbscript:msgbox(1)">x</a>',
  '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>',
  '<img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+">',
  '<svg onload=alert(1)><circle r="5"/></svg>',
  '<svg><script>alert(1)</script></svg>',
  '<svg><a xlink:href="javascript:alert(1)"><text x="0" y="10">x</text></a></svg>',
  '<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>',
  '<svg><set attributeName="onmouseover" to="alert(1)"/></svg>',
  '<svg><use href="data:image/svg+xml,<svg id=x onload=alert(1)>#x"/></svg>',
  '<svg><foreignObject><img src=x onerror=alert(1)></foreignObject></svg>',
  '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
  '<svg></p><style><a id="</style><img src=1 onerror=alert(1)>">',
  '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></p></noscript>',
  '<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>',
  '<iframe src="javascript:alert(1)"></iframe>',
  '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  '<iframe src="https://evil.example/embed"></iframe>',
  '<object data="javascript:alert(1)"></object>',
  '<embed src="data:text/html,<script>alert(1)</script>">',
  '<base href="https://evil.example/">',
  '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
  '<link rel="stylesheet" href="https://evil.example/x.css">',
  '<style>@import "https://evil.example/x.css";</style>',
  '<div style="background-image:url(javascript:alert(1))">x</div>',
  '<div style="width: expression(alert(1))">x</div>',
  '<div style="behavior: url(x.htc)">x</div>',
  '<div style="-moz-binding: url(x.xml#xss)">x</div>',
  '<div style="background: url(&quot;https://tracker.example/p.gif&quot;)">x</div>',
  '<div style="color: red; background: u\\72 l(https://x.example)">x</div>',
  '<p style="position:fixed;top:0;left:0;width:100%;height:100%">overlay</p>',
  '<form action="https://evil.example"><input name="password" type="password"><button>Go</button></form>',
  '<input type="text" value="phish" autofocus onfocus=alert(1)>',
  '<details open ontoggle=alert(1)>x</details>',
  '<video><source onerror=alert(1)></video>',
  '<audio src=x onerror=alert(1)></audio>',
  '<body onload=alert(1)>',
  '<a href="https://ok.example" target="_blank">ok</a><a ping="https://track.example">x</a>',
  '<img srcset="javascript:alert(1) 1x">',
  '<div is="custom-el" popover>x</div>',
  '<template><script>alert(1)</script></template>',
  '<xmp><img src=x onerror=alert(1)></xmp>',
  '<a href="#" onclick="alert(1)">x</a>',
  '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
];

test('every known XSS vector is neutralized by sanitizeHTML()', () => {
  for (const vector of XSS_VECTORS) {
    assertSafe(sanitizeHTML(vector), vector);
  }
});

test('the editor sanitizes initial content and setContent()', () => {
  for (const vector of XSS_VECTORS) {
    const editor = new EditKitEditor({ content: vector });
    assertSafe(editor.contentEl.innerHTML, `content: ${vector}`);
    editor.setContent(vector);
    assertSafe(editor.contentEl.innerHTML, `setContent: ${vector}`);
    assertSafe(editor.getHTML(), `getHTML: ${vector}`);
    editor.destroy();
  }
});

test('DOM clobbering names are removed', () => {
  const out = sanitizeHTML('<img name="getElementById"><form id="x"><input name="attributes"></form><a id="cookie" href="#">a</a>');
  const fragment = assertSafe(out, 'clobbering');
  assert.equal(fragment.querySelector('[name]'), null);
  assert.equal(fragment.querySelector('#cookie'), null, 'ids that shadow document properties are dropped');
});

test('text content is kept when unsafe wrappers are removed', () => {
  assert.equal(sanitizeHTML('<form><p>Keep me</p></form>'), '<p>Keep me</p>');
  assert.equal(sanitizeHTML('<p>a<script>b</script>c</p>'), '<p>ac</p>');
});

test('legitimate EditKit content round-trips unchanged in meaning', () => {
  const html = [
    '<h2 style="text-align: center">Title</h2>',
    '<p><strong>Bold</strong> <em>italic</em> <u>u</u> <s>s</s> <code>code</code> <kbd>K</kbd> H<sub>2</sub>O x<sup>2</sup></p>',
    '<p><span style="color: rgb(239, 68, 68); background-color: #fef08a; font-family: Inter; font-size: 18px">styled</span></p>',
    '<p><a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a> <a href="mailto:hi@example.com">mail</a> <a href="#section">anchor</a> <a href="/relative/path">rel</a></p>',
    '<table class="editkit-table" style="width: 100%; table-layout: fixed"><thead><tr><th style="background-color: #eef2ff; text-align: left">H</th></tr></thead><tbody><tr><td style="vertical-align: middle; border: 1px solid #ccc">C</td></tr></tbody></table>',
    '<ul class="editkit-task-list"><li class="editkit-task-item editkit-task-done"><input type="checkbox" checked class="editkit-task-checkbox"> <span>Task</span></li></ul>',
    '<ol style="list-style-type: lower-roman"><li>one</li></ol>',
    '<div class="editkit-panel editkit-panel--success" data-panel-type="success"><span class="editkit-panel-icon" contenteditable="false"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg></span><div class="editkit-panel-body"><p>Panel</p></div></div>',
    '<div class="editkit-math-block" data-math="x^2" contenteditable="false"><span class="editkit-math-rendered">x<sup>2</sup></span></div>',
    '<div class="editkit-columns-container" data-editkit-block="columns" data-layout="50-50"><div class="editkit-columns-row"><div class="editkit-column-item" data-col="1"><div class="editkit-column-body"><p>L</p></div></div></div></div>',
    '<div class="editkit-button-block" data-align="center"><a class="editkit-button" href="https://example.com" data-variant="solid" style="--btn-curr-col: #6366f1; border-radius: 8px">Click</a></div>',
    '<div class="editkit-chart-block" data-editkit-chart="bar"><div class="editkit-chart-bar" style="height: 60%"></div></div>',
    '<img class="editkit-image" src="https://example.com/a.png" alt="A" style="width: 480px; max-width: 100%; height: auto; display: block; margin: 1em 0; float: left">',
    '<img src="data:image/png;base64,iVBORw0KGgo=" alt="pasted">',
    '<figure><img src="https://example.com/b.webp" alt="B"><figcaption>Caption</figcaption></figure>',
    '<blockquote><p>Quote</p></blockquote><pre><code>const a = 1 &lt; 2;</code></pre><hr>',
    '<p dir="rtl" style="direction: rtl">مرحبا بالعالم</p><p>বাংলা লেখা ✓ 😀</p>',
    '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" allowfullscreen></iframe>',
  ].join('');

  const out = sanitizeHTML(html);
  const fragment = assertSafe(out, 'legit');
  const has = (selector) => assert.ok(fragment.querySelector(selector), `missing ${selector} in ${out}`);
  has('h2[style*="text-align"]');
  has('strong'); has('em'); has('u'); has('s'); has('code'); has('kbd'); has('sub'); has('sup');
  has('span[style*="color"][style*="font-size"]');
  has('a[href="https://example.com"][target="_blank"][rel~="noopener"]');
  has('a[href="mailto:hi@example.com"]');
  has('a[href="#section"]');
  has('a[href="/relative/path"]');
  has('table.editkit-table thead th[style*="background-color"]');
  has('td[style*="border"]');
  has('input.editkit-task-checkbox[type="checkbox"][checked]');
  has('ol[style*="lower-roman"]');
  has('.editkit-panel[data-panel-type="success"] .editkit-panel-icon[contenteditable="false"] svg circle');
  has('svg path[d]');
  has('.editkit-math-block[data-math="x^2"]');
  has('.editkit-columns-container[data-layout="50-50"] .editkit-column-item[data-col="1"]');
  has('a.editkit-button[style*="--btn-curr-col"]');
  has('.editkit-chart-bar[style*="height: 60%"]');
  has('img.editkit-image[style*="float: left"]');
  has('img[src^="data:image/png;base64,"]');
  has('figure figcaption');
  has('blockquote p'); has('pre code'); has('hr');
  has('p[dir="rtl"]');
  has('iframe[src^="https://www.youtube.com/embed/"][sandbox]');
  assert.ok(out.includes('বাংলা লেখা ✓ 😀'));
  assert.ok(out.includes('مرحبا بالعالم'));
});

test('CSS allowlist keeps safe declarations and drops unsafe ones', () => {
  assert.equal(sanitizeStyle('color: red; position: fixed; width: 10px'), 'color: red; width: 10px');
  assert.equal(sanitizeStyle('background: linear-gradient(90deg, #fff, #000)'), 'background: linear-gradient(90deg, #fff, #000)');
  assert.equal(sanitizeStyle('background: url(https://x.example/a.png)'), '');
  assert.equal(sanitizeStyle('font-family: "Open Sans", sans-serif; color: blue'), 'font-family: "Open Sans", sans-serif; color: blue');
  assert.equal(sanitizeStyle('--btn-curr-col: #fff'), '--btn-curr-col: #fff');
  assert.equal(sanitizeStyle('--x: #fff', { allowCustomProperties: false }), '');
});

test('allowlists are configurable', () => {
  const strict = createSanitizer({ forbiddenTags: ['table'], linkSchemes: ['https'], allowDataImages: false, embedHosts: [] });
  const out = strict('<table><tr><td>cell</td></tr></table><a href="http://plain.example">x</a><img src="data:image/png;base64,AAAA"><iframe src="https://www.youtube.com/embed/x"></iframe>');
  assert.equal(out.includes('<table'), false);
  assert.ok(out.includes('cell'));
  assert.equal(out.includes('http://plain.example'), false);
  assert.equal(out.includes('data:image'), false);
  assert.equal(out.includes('<iframe'), false);

  const extra = createSanitizer({ extraStyleProperties: ['position'], embedHosts: ['example.org'] });
  assert.ok(extra('<p style="position: relative">x</p>').includes('position: relative'));
  assert.ok(extra('<iframe src="https://example.org/embed"></iframe>').includes('sandbox'));
});

test('transform() runs before a final sanitization pass', () => {
  const sanitizer = createSanitizer({
    transform(root) {
      for (const p of root.querySelectorAll('p')) p.setAttribute('onclick', 'alert(1)');
      root.querySelector('p')?.insertAdjacentHTML('afterend', '<img src=x onerror=alert(1)>');
    },
  });
  assertSafe(sanitizer('<p>a</p>'), 'transform');
});

test('sanitize option: false keeps trusted HTML; a function replaces the policy', () => {
  const trusted = new EditKitEditor({ sanitize: false, content: '<p data-x="1" onclick="track()">t</p>' });
  assert.ok(trusted.contentEl.innerHTML.includes('onclick'), 'sanitize:false must keep backward-compatible trusted behavior');
  trusted.destroy();

  const custom = new EditKitEditor({ sanitize: (html) => html.replace(/secret/g, '***'), content: '<p>secret</p>' });
  assert.equal(custom.contentEl.innerHTML, '<p>***</p>');
  custom.destroy();
});

test('editor.sanitize() and server-side usage with an explicit window', () => {
  const editor = new EditKitEditor();
  assert.equal(editor.sanitize('<p onclick="x()">a</p>'), '<p>a</p>');
  editor.destroy();
  const server = new JSDOM('').window;
  assert.equal(sanitizeHTML('<b onmouseover=alert(1)>b</b>', {}, server), '<b>b</b>');
});

test('sanitizeHTML refuses to run without a DOM instead of returning unsafe input', async () => {
  const saved = globalThis.window;
  globalThis.window = undefined;
  try {
    assert.throws(() => sanitizeHTML('<img src=x onerror=alert(1)>'), /needs a DOM/);
  } finally {
    globalThis.window = saved;
  }
});

test('undo/redo snapshots are re-sanitized', async () => {
  const editor = new EditKitEditor({ content: '<p>one</p>' });
  // A third-party script mutates the live DOM; the typing debounce records it in history.
  editor.contentEl.innerHTML = '<p>two<img src=x onerror=alert(1)></p>';
  editor.contentEl.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 350));
  editor.setContent('<p>three</p>');
  editor.commands.undo();
  assert.ok(editor.contentEl.innerHTML.includes('two'), `expected tampered snapshot to be restored, got ${editor.contentEl.innerHTML}`);
  assertSafe(editor.contentEl.innerHTML, 'undo');
  editor.commands.redo();
  assertSafe(editor.contentEl.innerHTML, 'redo');
  editor.destroy();
});

function selectEnd(editor) {
  const range = window.document.createRange();
  range.selectNodeContents(editor.contentEl.lastChild);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function transfer(data) {
  return {
    items: null,
    files: [],
    getData: (type) => data[type] ?? '',
  };
}

test('pasted HTML is sanitized before insertion', () => {
  const editor = new EditKitEditor({ content: '<p>start</p>' });
  window.document.body.appendChild(editor.root);
  editor.contentEl.focus();
  selectEnd(editor);
  const event = new window.Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: transfer({ 'text/html': '<p>pasted<img src=x onerror=alert(1)><a href="javascript:alert(1)">l</a></p><script>alert(2)</script>' }) });
  editor.contentEl.dispatchEvent(event);
  assert.ok(event.defaultPrevented);
  const html = editor.contentEl.innerHTML;
  assertSafe(html, 'paste');
  assert.ok(html.includes('pasted'));
  editor.destroy();
});

test('dropped external HTML is sanitized; drops handled by blocks are left alone', () => {
  const editor = new EditKitEditor({ content: '<p>start</p>' });
  window.document.body.appendChild(editor.root);
  editor.contentEl.focus();
  selectEnd(editor);

  const drop = new window.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(drop, 'dataTransfer', { value: transfer({ 'text/html': '<p>dropped<svg onload=alert(1)></svg><iframe src="https://evil.example"></iframe></p>' }) });
  editor.contentEl.dispatchEvent(drop);
  assert.ok(drop.defaultPrevented, 'external drops are intercepted');
  assertSafe(editor.contentEl.innerHTML, 'drop');
  assert.ok(editor.contentEl.innerHTML.includes('dropped'));

  const handled = new window.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(handled, 'dataTransfer', { value: transfer({ 'text/html': '<p>should-not-insert</p>' }) });
  handled.preventDefault();
  editor.contentEl.dispatchEvent(handled);
  assert.equal(editor.contentEl.innerHTML.includes('should-not-insert'), false);
  editor.destroy();
});

test('insertPanel initial content is sanitized', () => {
  const editor = new EditKitEditor({ content: '<p>x</p>' });
  window.document.body.appendChild(editor.root);
  editor.contentEl.focus();
  selectEnd(editor);
  editor.commands.insertPanel('info', 'Hi <img src=x onerror=alert(1)>');
  assertSafe(editor.contentEl.innerHTML, 'panel');
  assert.ok(editor.contentEl.querySelector('.editkit-panel-body').textContent.includes('Hi'));
  editor.destroy();
});

test('pasting after typing creates a separate undo step', async () => {
  const editor = new EditKitEditor({ content: '<p>a</p>' });
  window.document.body.appendChild(editor.root);
  editor.contentEl.focus();
  selectEnd(editor);
  editor.contentEl.querySelector('p').textContent = 'typed';
  editor.contentEl.dispatchEvent(new window.Event('input', { bubbles: true }));
  selectEnd(editor);
  const event = new window.Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: transfer({ 'text/html': '<p>pasted</p>' }) });
  editor.contentEl.dispatchEvent(event);
  editor.commands.undo();
  assert.ok(editor.getHTML().includes('typed'), `undo should keep the typed text, got ${editor.getHTML()}`);
  assert.equal(editor.getHTML().includes('pasted'), false);
  editor.destroy();
});

test('file attachment cards escape malicious file names', async () => {
  const { EditKitToolbar } = await import('../packages/ui/dist/index.js');
  // jsdom has no canvas; the signature modal only needs a no-op 2D context.
  window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {} });
  const editor = new EditKitEditor({ content: '<p>x</p>' });
  window.document.body.appendChild(editor.root);
  const toolbar = new EditKitToolbar(editor);
  const realCreate = window.document.createElement.bind(window.document);
  let fileInput;
  window.document.createElement = (tag, ...rest) => {
    const el = realCreate(tag, ...rest);
    if (tag === 'input') fileInput = el;
    return el;
  };
  try {
    toolbar._triggerFileUpload();
    const file = new window.File(['data'], '<img src=x onerror=alert(1)>.pdf', { type: 'application/pdf' });
    Object.defineProperty(fileInput, 'files', { value: [file] });
    fileInput.onchange();
  } finally {
    window.document.createElement = realCreate;
  }
  const card = editor.contentEl.querySelector('.editkit-file-card');
  assert.ok(card, 'card was inserted');
  assert.equal(card.querySelector('.editkit-file-card-name').textContent, '<img src=x onerror=alert(1)>.pdf');
  assert.equal(card.querySelector('.editkit-file-card-name img'), null, 'file name must stay text');
  toolbar.destroy();
  editor.destroy();
});

test('setJSON sanitizes htmlBlock nodes before insertion', () => {
  const editor = new EditKitEditor({ content: '<p>x</p>' });
  window.document.body.appendChild(editor.root);
  editor.setJSON({
    type: 'doc',
    version: 2,
    content: [{
      type: 'htmlBlock',
      attrs: { html: '<div onclick="alert(1)"><img src=x onerror="alert(2)">safe</div>' },
    }],
  });
  const html = editor.getHTML();
  assertSafe(html, 'htmlBlock');
  assert.equal(html.includes('onerror'), false);
  assert.equal(html.includes('onclick'), false);
  editor.destroy();
});

test('details/summary blocks survive while ontoggle is removed', () => {
  const editor = new EditKitEditor({
    content: '<details open ontoggle="alert(1)"><summary>Title</summary><p>Body</p></details>',
  });
  window.document.body.appendChild(editor.root);
  const html = editor.getHTML();
  assert.ok(html.includes('<details'), `details was removed: ${html}`);
  assert.ok(html.includes('<summary>Title</summary>'), `summary was removed: ${html}`);
  assert.equal(html.includes('ontoggle'), false);
  assertSafe(html, 'details block');
  editor.destroy();
});

test('embedded HTML blocks sanitize srcdoc and keep an empty sandbox', async () => {
  const { createHtmlBlock } = await import('../packages/ui/dist/index.js');
  const editor = new EditKitEditor({ content: '<p>x</p>' });
  window.document.body.appendChild(editor.root);
  const block = createHtmlBlock(editor, '<div onclick="alert(1)"><script>alert(2)</script><img src=x onerror="alert(3)">ok</div>');
  editor.insertBlockNode(block);
  const iframe = editor.contentEl.querySelector('iframe');
  assert.ok(iframe, 'iframe should be rendered');
  assert.equal(iframe.getAttribute('sandbox'), '', 'HTML block iframe must have an empty sandbox');
  assert.equal(iframe.srcdoc.includes('onclick'), false);
  assert.equal(iframe.srcdoc.includes('onerror'), false);
  assert.equal(iframe.srcdoc.includes('<script'), false);
  assert.equal(editor.getHTML().includes('srcdoc='), false, 'srcdoc must not be saved as HTML');
  editor.destroy();
});
