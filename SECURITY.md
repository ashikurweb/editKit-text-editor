# Security Policy

## Supported versions

Security fixes are released for the latest published version of `editkit-text-editor` and the `@editkit/*` packages.

## Reporting a vulnerability

Please do not open a public issue for security problems. Report them privately through [GitHub Security Advisories](https://github.com/ashikurweb/editKit-text-editor/security/advisories/new).

Include the affected version, a description of the problem, and steps or HTML to reproduce it. You will get a response as soon as possible, and a fix will be released before details are made public.

## Content handling

HTML entering the editor (content, `setContent()`, paste, drag-and-drop, undo/redo) is sanitized by default with a DOMPurify-based allowlist. It can be configured or disabled with the `sanitize` option. Still sanitize on the server before storing or rendering HTML. See [Content safety](README.md#content-safety).

Security regression tests live in `scripts/security.test.mjs` and run as part of `pnpm verify`. When reporting a bypass, include the payload so it can be added to that suite.
