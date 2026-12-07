// ============================================================
// EditKit Editor — Playground Demo (EditKit Inspired UI)
// ============================================================

import { createEditor, Extension } from '@editkit/core';
import { createToolbar, BubbleMenu, TableFloatingMenu, ImageFloatingMenu } from '@editkit/ui';
import '@editkit/ui/styles';
import './style.css';

// Start the playground with a clean editor surface.
const SAMPLE_CONTENT = '<p><br></p>';

// ── Example Custom Plugin ──
class WordCounterPlugin extends Extension {
  get name() { return 'wordCounter'; }

  onUpdate(editor: any) {
    const text = editor.getText();
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const chars = text.length;
    const wordEl = document.getElementById('words-count');
    const charEl = document.getElementById('chars-count');
    if (wordEl) wordEl.textContent = `Words: ${words}`;
    if (charEl) charEl.textContent = `Characters: ${chars}`;
  }
}

function init() {
  const app = document.getElementById('app')!;
  app.innerHTML = '';

  // ── Header Banner (Exact match from screenshot: • TRY IT YOURSELF — EDITKIT | THE EDITOR RENDERING THIS PAGE) ──
  const topBanner = document.createElement('div');
  topBanner.className = 'editkit-top-banner';
  topBanner.innerHTML = `
    <div class="editkit-banner-left">
      <span class="editkit-banner-dot"></span>
      <span class="editkit-banner-title">TRY IT YOURSELF — <strong>EDITKIT</strong></span>
      <span class="editkit-banner-sep">|</span>
      <span class="editkit-banner-sub">THE EDITOR RENDERING THIS PAGE</span>
    </div>
    <div class="editkit-banner-right">
      <button id="theme-btn" class="editkit-theme-toggle" title="Toggle Light/Dark Theme">
        <span class="theme-icon-sun">☀️</span>
        <span class="theme-icon-moon">🌙</span>
        <span id="theme-text">Dark Mode</span>
      </button>
    </div>
  `;
  app.appendChild(topBanner);

  // ── Main Container ──
  const main = document.createElement('main');
  main.className = 'editkit-main';

  // Editor Card Wrapper
  const editorCard = document.createElement('div');
  editorCard.className = 'editkit-editor-card';

  main.appendChild(editorCard);
  app.appendChild(main);

  // ── Initialize Editor ──
  let currentTheme: 'dark' | 'light' = 'dark';

  const editor = createEditor({
    content: SAMPLE_CONTENT.trim(),
    theme: currentTheme,
    defaultFontFamily: 'DM Sans',
    defaultFontSize: 14,
    extensions: [new WordCounterPlugin()],
  });

  // ── Initialize Toolbar ──
  const toolbar = createToolbar(editor);
  editor.root.insertBefore(toolbar.element, editor.contentEl);

  // ── Initialize Floating Menus ──
  const bubbleMenu = new BubbleMenu(editor);
  bubbleMenu.mount(editor.root);

  const tableMenu = new TableFloatingMenu(editor);
  tableMenu.mount(editor.root);

  const imageMenu = new ImageFloatingMenu(editor);
  imageMenu.mount(editor.root);

  // ── Mount Editor into Card ──
  editor.mount(editorCard);

  // ── Bottom Status Bar inside Card (Matching Screenshot bottom footer) ──
  const bottomBar = document.createElement('div');
  bottomBar.className = 'editkit-bottom-bar';
  bottomBar.innerHTML = `
    <div class="editkit-bottom-left">
      <span id="words-count">Words: 0</span>
      <span class="editkit-stat-space"></span>
      <span id="chars-count">Characters: 0</span>
    </div>
    <div class="editkit-bottom-right">
      <a href="#feature" class="editkit-footer-link">💡 Suggest a Feature</a>
      <a href="#bug" class="editkit-footer-link">🐞 Report a Bug</a>
    <span class="editkit-version-badge">v2.0.5</span>
    </div>
  `;
  editor.root.appendChild(bottomBar);

  // Trigger initial word count
  editor.extensionManager.emitUpdate();

  // ── Theme Switcher ──
  const themeBtn = document.getElementById('theme-btn')!;
  const themeText = document.getElementById('theme-text')!;

  themeBtn.addEventListener('click', () => {
    currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
    editor.setTheme(currentTheme);
    document.documentElement.setAttribute('data-theme', currentTheme);
    themeText.textContent = currentTheme === 'dark' ? 'Dark Mode' : 'Light Mode';
    themeBtn.classList.toggle('editkit-theme-toggle--light', currentTheme === 'light');
  });

  // ── Developer Showcase Section Below Editor ──
  const devSection = document.createElement('section');
  devSection.className = 'editkit-dev-section';
  devSection.innerHTML = `
    <div class="editkit-dev-grid">
      <div class="editkit-dev-card">
        <h3>🔌 Custom Plugin System</h3>
        <p>Register custom plugins, commands, toolbar items &amp; shortcuts:</p>
        <pre><code>import { Extension } from '@editkit/core';

class MentionsPlugin extends Extension {
  get name() { return 'mentions'; }
  defineKeyboardShortcuts() {
    return {
      '@': (editor) => this.openMentions(editor),
    };
  }
}</code></pre>
      </div>
      <div class="editkit-dev-card">
        <h3>🎨 CSS Variable Theming</h3>
        <p>Override any design token in plain CSS without touching TS/JS:</p>
        <pre><code>[data-editkit] {
  --editkit-card-bg: #141519;
  --editkit-toolbar-bg: #18191e;
  --editkit-primary: #7c3aed;
  --editkit-table-header-bg: #2d3342;
  --editkit-font: 'DM Sans', sans-serif;
}</code></pre>
      </div>
    </div>
  `;
  main.appendChild(devSection);
}

// ── Boot ──
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
