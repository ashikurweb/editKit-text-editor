# Contributing to EditKit Text Editor

Thanks for helping improve EditKit.

## Setup

```bash
pnpm install
pnpm playground   # run the demo app
pnpm verify       # typecheck, tests, build and package checks
```

## Repository layout

- `packages/core` — framework-agnostic editor engine (`@editkit/core`)
- `packages/ui` — toolbar, menus, modals and styles (`@editkit/ui`)
- `packages/react`, `packages/vue`, `packages/svelte` — framework integrations
- `src` — the all-in-one `editkit-text-editor` package entry points
- `apps/playground` — local demo

## Pull requests

- Keep changes focused and backward compatible with the public API.
- Run `pnpm verify` before opening a pull request.
- Describe the change and how you tested it.

Report bugs and request features in [GitHub issues](https://github.com/ashikurweb/editKit-text-editor/issues).
