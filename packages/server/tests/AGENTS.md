# Server test conventions

- `tests/unit/` (`server-unit`) covers pure server logic with no database; `tests/it/` (`server-it`) covers integration
  tests needing a real database and mirrors `src/`. Both are defined in `@kobato/test/projects/server-projects.ts` and
  run on vmThreads; a file that needs a real realm — it relies on `instanceof Error` for an error thrown by `node:fs`,
  SQLite, or fetch — is named `*.iso.test.ts` and runs in the `-iso-` twin instead. Files that spin up the real DuckDB
  engine live in `tests/it/` named `*.duckdb.test.ts` and run only in `server-duckdb`. Run with
  `pnpm test packages/server`.
- Test-only binary fixtures live under `tests/fixtures/`; never reach into `tools/test` by upward path.
- Tests exercising the real (unmocked) rate limiter call `__resetRateLimitsForTests()` in `beforeEach` — the limiter is
  a process-level Map, so budgets otherwise leak across tests within a file.
- The unit/it setup wrappers clean scheduler state in `afterAll` through `stopScheduledJobsForTests()` from
  `tests/utils/stop-scheduled-jobs`, which reaches `scheduler-utils` through a dynamic `import()`; the wrappers must
  never statically import it (or anything reaching `lifecycle` / `job-run-recorder`): a static import would instantiate
  the product modules before a file's `vi.mock` registers and silently defeat the mock.
- The unit/it setup wrappers call `installZodMessageIds()` the way `start-kobato` does, so a Zod issue carries its
  message id in tests exactly as it does in production (`apps/kobato/tests/arch/zod-message-ids.test.ts`).
- Server-owned `tests/utils/` helpers own the database lifecycle and the DuckDB sidecar and are also consumed by app
  route suites through the sanctioned cross-package helper seam; generic infrastructure comes from `@kobato/test`. Pure
  SQLite/Drizzle operations, migration tests, and the DuckDB persistence/query modules' tests live in
  `packages/db/tests/`; server composition wiring, batchers, lifecycle, and SQLite-side maintenance stay here.
- `tests/utils/integration-db.ts` boots the engine: importing the util runs `bootDatabase()` once per process (top-level
  await; importing `bootstrap/db-lifecycle` itself boots nothing), so the synchronous `getTestDb()` /
  `getTestDatabaseHandle()` work at module scope. Every suite reaches the database through this util and never imports
  `@kobato/server/bootstrap/db-lifecycle` directly — the specifier belongs to the util alone
  (`apps/kobato/tests/arch/server-test-db-boot.test.ts`).
