# UI test conventions

- `tests/unit/` (`ui-unit`) covers primitives, generic hooks, providers, the document shell
  (`tests/unit/components/document-shell/`), the notifications family (`tests/unit/components/notifications/`), the
  workspace reuse families (`tests/unit/components/filter-bar/`,
  `tests/unit/lib/{sortable,use-file-upload, use-admin-infinite-list,mask}.test.*`), and style/token contracts
  (`tests/unit/contract/` runs in the same project). `tests/snaps/` (`ui-snaps`) covers primitive SSR snapshots (`Image`
  included) and the reuse families' SSR snapshots (`tests/snaps/components/admin-shared.test.tsx`,
  `tests/snaps/components/image-edit/`). Both are defined in `@kobato/test/projects/ui-projects.ts` and run on vmThreads
  (a fresh VM context per file; `ui-unit` on happy-dom). Run with `pnpm test packages/ui`.
- Product-component tests live in the consuming surfaces (`apps/kobato/tests/{unit,snaps}/ui`; sayaka's tests exercise
  its own fork under `apps/sayaka/tests` against sayaka's own `tests/utils` copies of these helpers).
  `tests/utils/render.tsx` is the canonical web render helper — it mounts the full provider stack (QueryClientProvider →
  ThemeProvider → settings bundle → `DocumentFactsProvider` → `I18nProvider` over `TEST_DOCUMENT_FACTS`) — with
  `tests/utils/i18n-render.tsx` + `tests/utils/hook.tsx` the i18n-only variants and `tests/utils/document-facts.ts` the
  canonical `DocumentFacts` fixture (`TEST_DOCUMENT_FACTS`, `documentFactsFor`) — kobato's app and the other packages
  import them cross-package; a test rendering a module that reads document facts through the i18n-only helpers mounts
  `DocumentFactsProvider` (or the shell) above it. Generic infrastructure comes from `@kobato/test`.
