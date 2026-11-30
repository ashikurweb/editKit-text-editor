# EditKit Text Editor UI — Toolbar & Menus for the Rich Text Editor (`@editkit/ui`)

<p align="center">
  <strong>Toolbar, floating menus, modals, color picker, and themes for EditKit Text Editor</strong>
</p>

`@editkit/ui` provides the toolbar and visual components for [EditKit Text Editor](https://www.npmjs.com/package/editkit-text-editor), a TypeScript WYSIWYG editor for React, Vue, Svelte, and vanilla JavaScript.

<p align="center">
  <a href="https://www.npmjs.com/package/@editkit/ui"><img src="https://img.shields.io/npm/v/@editkit/ui?logo=npm" alt="@editkit/ui npm version" /></a>
  <a href="https://www.npmjs.com/package/@editkit/ui"><img src="https://img.shields.io/npm/dm/@editkit/ui?logo=npm" alt="@editkit/ui monthly downloads" /></a>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white" alt="TypeScript Ready" />
  <img src="https://img.shields.io/badge/Editor%20UI-First%20Party-8b5cf6" alt="First-party editor UI" />
  <img src="https://img.shields.io/badge/License-MIT-green.svg" alt="License" />
</p>

---

## 📦 Installation

```bash
npm install @editkit/ui @editkit/core
# or
pnpm add @editkit/ui @editkit/core
```

For the all-in-one package, install `editkit-text-editor` and import the stylesheet from `editkit-text-editor/styles`.

## 🎨 Styles Import

```ts
import '@editkit/ui/styles';
```

## 🚀 Components Included

- **`createToolbar(editor, config)`** — Full formatting toolbar with granular feature props
- **`BubbleMenu`** — Floating text selection bubble menu
- **`TableFloatingMenu`** — Contextual table actions menu
- **`ImageFloatingMenu`** — Floating image resize bar
- **`ColorPickerPopover`** — 2D HSV color picker
- **`EmojiPicker`** & **`SymbolPicker`**

Toolbar and floating-menu instances release their listeners when the editor is destroyed. You can also call each component's idempotent `destroy()` method when managing it independently.

## Customization

Pass `features` to `createToolbar()` to keep the default UI while hiding individual controls, or pass typed `items` to append application-specific buttons. Items declared through core `customToolbarItems` or an extension's `defineToolbarItems()` are included automatically. Theme colors, spacing, and radii are exposed as scoped `--editkit-*` CSS variables.

## Content safety

Content is sanitized by default with EditKit's DOMPurify-based policy. Use the `sanitize` editor option to adjust allowlists, pass your own sanitizer function, or `false` for trusted HTML. Sanitize again on your server before storing or rendering saved HTML. See [Content safety](https://github.com/ashikurweb/editKit-text-editor#content-safety).

---

## 📄 License

MIT © [Ashikur Rahman](https://github.com/ashikurweb)
