# API test conventions

- `tests/unit/` (`api-unit`) pins the SDK without an engine or a DOM: the contract shapes (the per-domain wire pins, the
  `defineProcedure` factory, and the frozen `publicRead` / `csrfExempt` / `requestTimeoutMs` / `requestBodyLimit` key
  sets), the React-free transport under `client/`, and the contract floor under `floor/`. There is no `it/` or `snaps/`
  tree: nothing here boots a server or renders markup.
- The two projects are defined in `@kobato/test/projects/api-projects.ts` and share the node environment and
  `@kobato/test/setup/node`: `api-unit` runs on shared workers; a file that registers module mocks (`vi.mock`) is named
  `*.iso.test.ts` and runs in `api-iso-unit`; a mock-free file (`vi.spyOn` on a local instance included) keeps the plain
  suffix. Run with `pnpm test packages/api`.
- Tests import production code through the package specifier (`@kobato/api/...`) and never reach a UI package, an app,
  or the server. `tests/utils/i18n.ts` is the workspace-canonical translator fixture (`makeTranslator`, `tZhCN`,
  `rootMatchesWithI18n`) and `tests/utils/catalog.ts` the workspace-canonical content and DTO fixture; the
  kobato-backend double is the sdk's testing kit (`@kobato/sdk/testing/stub-kobato`).
