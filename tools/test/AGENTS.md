# @kobato/test — everything an in-process test needs

`@kobato/test` is the Vitest infrastructure of the workspace: fixtures and doubles, the shared setups, the Vitest
project table (`src/projects/`), `deep-freeze`, `repo-root`, `vitest.base.ts`, `vitest.define.ts` and their like. It is
PRODUCT-FREE — it imports no `@kobato/*` product package and declares none (`apps/kobato/tests/arch/package-dag.test.ts`
pins every src file), so every product package may depend on it for its tests without forming a workspace cycle.
Everything that runs out of process lives in `@kobato/pack`'s `src/instance/` layer, which depends on this package and
is never imported by it: `pack` → `test` is the only direction between the two tooling packages.

A helper that models a product shape (settings bundle, DB lifecycle, oRPC caller, render helpers, lexical fixtures)
lives in ONE canonical owner package's `tests/utils/`, imported cross-package as `@kobato/<owner>/tests/utils/<name>` —
the one sanctioned cross-package `tests/` edge. Product-coupled fixtures must not move back here. Canonical owners:
`@kobato/api/tests/utils/{blog-settings,i18n,catalog}` (`blog-settings.ts` is the settings-bundle literal; the snapshot
setter the backend's tests reset through is `@kobato/server/tests/utils/blog-settings.ts`), the sdk's published testing
kit (`@kobato/sdk/testing/{stub-kobato,notifications}`), `@kobato/document/tests/utils/lexical.ts` (the Lexical
document-model fixture), `@kobato/sdk/tests/utils/host.tsx` (the inkling host-context wrapper), the workspace's own web
render helpers under `apps/kobato/tests/utils/` (`render.tsx` mounts the whole provider stack so a test using it mounts
no provider itself; `i18n-render`, `hook`, and the `DocumentFacts` fixture), and the server harnesses under
`@kobato/server/tests/utils/` (session, mail capture, integration DBs, request context). The settings-mutation mock and
the dialog content shell are the kobato app's own (`apps/kobato/tests/utils/settings-mutation-mock.ts`,
`apps/kobato/tests/utils/dialog-content-mock.tsx`), registered at module scope the way `mock-react-query` registers
TanStack Query.

## Import surface

Import generic helpers as `@kobato/test/<name>` — every module in `src/` is a product-free double or fake; reach for an
existing one before writing a new one. Load-bearing modules: `repo-root` (the single `REPO_ROOT` anchor — never
hand-count `../` hops), `vitest-base` (`vitestTestBase`, the pool/worker/isolation defaults every project spreads),
`flush-macrotask` (`flushMacrotask`, the zero-delay yield that drains pending microtasks before an absence assertion),
`web-streams` (the vmThreads shims: base streams install per missing global, and a missing codec stream replaces the
whole set with the consistent Node one — Node's codec streams do not interoperate with a DOM realm's own streams),
`dom-globals` (the vmThreads shim), and `vitest.define` (`testDefine`, the compile-time `__APP_*__` constants). No
file-list scanners here and none may be added: project membership is expressed by include globs alone (directory purpose
plus the `*.duckdb.test.ts` / `*.iso.test.ts` suffixes).

## Project registry

`projects/registry.ts` exports `allTestProjects`, the ordered table the root `vitest.config.ts` spreads into
`test.projects` (`apps/kobato/tests/arch/vitest-project-registry.test.ts`). Each module group has ONE multi-project
owner (`{api,sdk,db,server}-projects.ts`, which also owns its `*-duckdb` and `-iso-*` twins — plus `api-snaps` for api
and the sdk's React card specs of `sdk-web-unit`); single-project packages keep a package-local
`tests/**/vitest.config.ts` on `vitestTestBase`, referenced by path (`document-unit`, and `inkling-unit` through the
`inklingUnitProject(plugins)` factory). Each app owns its projects in `projects/<app>-app-projects.ts`: the kobato app's
six trees (`app-arch` on the product-free Node setup, `app-unit` / `app-snaps` on vmThreads, the forks-pool
`app-tz-unit` for the one runtime-`TZ` write, and the isolated `app-it` / `app-duckdb`), and sayaka's three
(`sayaka-unit` / `sayaka-snaps` on vmThreads with no server/db seams, and `sayaka-it` — the public route loaders driven
through the stub-Kobato harness — on `threads` with 30 s test and 120 s hook timeouts).

`projects/iso-project.ts` is the twin factory: `isoTestGlob(tree)` is the one spelling of `**/*.iso.test.{ts,tsx}` — a
tree's default project excludes it, its `-iso-` twin (`threads`, `isolate: true`) includes it, and both spread
`vitestTestBase`. `*.iso.test.ts` marks a file that cannot run on its tree's default pool: a mock-registering file on a
shared `threads` tree, or a file that needs a real realm on a `vmThreads` tree.

## Setup files

`setup/{node,dom,snaps}.ts` are product-free and layered — node base → DOM additions → snapshot-only (snapshot trees
never mount React). `node.ts` preloads `@date-fns/tz` so `TZDate` binds the real `Date` constructor before any
`vi.useFakeTimers()` — keep that ordering. Pure Node projects point at `setup/node`, DOM-rendering projects at
`setup/dom` or `setup/snaps`; a project config points at a product-state owner's wrapper under
`<pkg>/tests/utils/setup/` (vmThreads wrappers call `web-streams`' `installWebStreamGlobals()` first). The base owns the
`afterEach` real-timer restore — wrappers install what the product entry installs for the process (the kobato app's and
the server's call `installZodMessageIds()`) and reset product state only; they never duplicate timer cleanup
(`apps/kobato/tests/arch/test-setup-conventions.test.ts`).

## Worker isolation

- Hard constraint: `vitestTestBase` keeps `isolate: false`, and `isolate: true` appears only in the projects listed in
  `ISOLATED_PROJECTS` (`apps/kobato/tests/arch/vitest-project-registry.test.ts`). A failing test is never fixed by
  flipping the default or isolating a whole tree: rename the file to `*.iso.test.ts`, or move the tree to `vmThreads`.
- Pool defaults: `pool: 'threads'`, `maxWorkers: 4`, `isolate: false` — a worker thread is reused across the files of
  its project; each pool name has its own four-worker budget. `vmThreads` (a fresh VM context per file, worker reused)
  is the pool for every tree whose files register module mocks or hold module-scoped product state; a shared `threads`
  tree keeps only mock-free files, because under a shared module registry a `vi.mock` binds into whichever importer is
  evaluated next and stays bound for every later file in the worker. The same suffix moves a `vmThreads` file that needs
  a real realm — `instanceof Error` is false for an error thrown by `node:fs`, SQLite, or fetch from outside the VM
  context. `app-tz-unit` runs forks for its runtime `process.env.TZ` write.
- SQLite: one in-memory database per file, and one per worker on a shared `threads` tree; `clearAllTables(db)` resets
  tables and `sqlite_sequence`. File-backed flows: `createTestDatabaseFile()` returns a fresh migrated temp file.
  DuckDB: per-run sidecar files in the `*-duckdb` projects; DB-owned handles close directly after their awaited writes,
  server suites settle or reset batchers first.
- Fake timers go in `beforeEach`, never at module scope. Tests that write tables call `clearAllTables(db)` in
  `beforeEach`.
