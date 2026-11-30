# Notes for contributors and coding agents

## Commands

- `pnpm install`: install the workspace
- `pnpm verify`: typecheck, tests, build and package smoke test (CI runs this)
- `pnpm test:security`: HTML sanitization regression suite (`scripts/security.test.mjs`)
- `pnpm playground`: local demo app

Tests import the built `dist` output, so build a package (`pnpm --filter @editkit/core build`) before running a single test file.

## Layout

- `packages/core`: editor engine. Only runtime dependency: `dompurify`.
- `packages/ui`: toolbar, menus, modals and `src/styles/editor.css`
- `packages/react`, `packages/vue`, `packages/svelte`: framework integrations
- `src`, `types`: the umbrella `editkit-text-editor` package (types are hand-written; keep them in sync)
- `docs/ROADMAP.md`: audit and feature checklist. Update statuses when you ship something.
- `docs/AI_TASK_PROMPTS.md`: phase-by-phase task prompts and verification checklists.

## Rules

- Every HTML string that reaches the DOM inside the editor must go through the editor's sanitizer (`editor.sanitize()`, or `_setHTML` / `_setContentHTML` in core). Never interpolate user-controlled values into HTML templates; build nodes or escape.
- Add a regression case to `scripts/security.test.mjs` for any sanitization change or fixed bypass.
- Keep the public API backward compatible; document behavior changes in `CHANGELOG.md`.
- All public packages share one version number (`scripts/package-smoke.mjs` enforces it).
- Do not publish to npm without explicit approval from the maintainer.
- No AI features in this project.
