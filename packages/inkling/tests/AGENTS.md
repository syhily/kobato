# Inkling test conventions

- `tests/` (`inkling-unit`) is the single inkling suite (jsdom, globals off, vmThreads) and mirrors
  `packages/inkling/src` under `tests/unit/`. The project is built by the `inklingUnitProject` factory
  (`@kobato/test/projects/inkling-unit.ts`) and instantiated by `tests/vitest.config.ts`, a package-local Vitest config
  on `vitestTestBase` owning the React/SVGR Vite plugins. Run `pnpm test:inkling`.
- `tests/setup.ts` wraps `@kobato/test/setup/dom` and installs the inkling jsdom fallbacks through
  `@kobato/test/dom-globals`' `installDomGlobals()`.
- `tests/unit/cards/music-player/music-player.test.tsx` is the one spec about the sdk's card — the headless-fallback
  parity pin, which needs the headless renderer; an unregistered decorate slot throws on first card render. The
  host-context wrapper and the match-media stub are the sdk's (`@kobato/sdk/tests/utils/*`).
- `tests/utils/` holds HELPERS ONLY, never a `*.test.ts`; tree-specific helpers sit beside their tree — never a nested
  `test-utils/` directory or an `index.ts` barrel. The comment surface's tests live with it in `apps/kobato/tests`.
- The WORKSPACE-canonical Lexical document-model fixture is `@kobato/document/tests/utils/lexical`; the workspace test
  trees and this package's own tests import it from there. Import helpers through `@kobato/inkling/tests/utils/...`;
  production internals import each other as `@kobato/inkling/<path>`.
