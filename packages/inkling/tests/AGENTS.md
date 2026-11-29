# Inkling test conventions

- `tests/` (`inkling-unit`) is the single inkling suite (jsdom, globals off, vmThreads) and mirrors
  `packages/inkling/src` under `tests/unit/`. The project is built by the `inklingUnitProject` factory in
  `@kobato/test/projects/inkling-unit.ts` (which owns the include glob) and instantiated by `tests/vitest.config.ts` — a
  package-local Vitest config on `vitestTestBase` in the pattern `tools/test/AGENTS.md` documents for single-project
  packages (`sdk-unit` and fonts' unit suite are the siblings), this one owning the React/SVGR Vite plugins; the root
  registry references the config by path. Run `pnpm test:inkling`.
- `tests/setup.ts` wraps `@kobato/test/setup/dom` (jest-dom, cleanup) and installs the inkling jsdom fallbacks through
  `@kobato/test/dom-globals`' `installDomGlobals()` (the web-streams shim, then DOMParser, ResizeObserver,
  IntersectionObserver, and the in-memory `localStorage`).
- Layout: `tests/unit/...` mirrors `src/` for `*.test.*` files (the rendered card family's specs included, under
  `tests/unit/cards/`). `tests/utils/` holds HELPERS ONLY (`test-editor.ts`, `render-live.ts`, fixtures, `host.tsx` —
  the inkling host-context wrapper/hook-renderer over `@kobato/api/tests/utils/i18n`'s `makeTranslator`), never a
  `*.test.ts`. Tree-specific helpers sit beside their tree (`tests/unit/nodes/base/test-helpers.ts`,
  `tests/unit/transforms/test-helpers.ts`) — never a nested `test-utils/` directory or an `index.ts` barrel. The comment
  surface's tests live with it in `packages/ui/tests` (`ui-unit`).
- `tests/utils/lexical.ts` is the WORKSPACE-canonical Lexical document-model fixture: this package's own tests and the
  workspace test trees (`apps/kobato/tests/unit`, `apps/kobato/tests/snaps`) import it — for those trees, with
  `tests/utils/host.tsx`, one of the two sanctioned `@kobato/inkling/tests/*` deep imports, pinned by
  `apps/kobato/tests/arch/package-dag.test.ts`. Import helpers through `@kobato/inkling/tests/utils/...`; production
  internals import each other as `@kobato/inkling/<path>` (a directory entry is `@kobato/inkling/<dir>/index`) rather
  than through relative traversal.
