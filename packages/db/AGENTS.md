# Database module conventions

`@kobato/db` owns SQLite content persistence and the DuckDB analytics sidecar: connections, schemas, row types, semantic
operations, migrations, and error classification. It depends on `@kobato/api` (the contract floor) and
`@kobato/document` (the stored document model); never on `@kobato/server`, web, or UI packages. Import source modules
directly as `@kobato/db/<path>` (internal imports too); there is no barrel.

- `src/sqlite/` and `src/duckdb/` are separate engine planes. `sqlite/database.ts` owns the shared `:memory:` sentinels,
  the opaque `Database`/`DatabaseHandle` tokens, and the only SQLite unwrap helpers; `duckdb/connection.ts` is the only
  DuckDB token conversion seam. `drizzle/{sqlite,duckdb}/` hold the versioned migrations applied during engine
  initialization (`packages/db/drizzle/AGENTS.md`).
- `sqlite/schema/` contains persistence schema and canonical enum lists only; domain validation and wire DTOs stay in
  `@kobato/api/contracts` or the owning server domain. The post and page meta tables spread one shared content metadata
  column definition (`src/sqlite/schema/content-meta-columns.ts`); every shared field stays pinned against
  `@kobato/api`'s declaration by `tests/unit/sqlite/content-meta-columns.test.ts`. `comment.body` holds the comment's
  Markdown source as plain text.
- `sqlite/operations/` owns every SQLite query and transaction behind semantic operations, grouped by `content/`,
  `taxonomy/`, `identity/`, `engagement/`, or `system/` — no flat modules; split large modules by responsibility, not by
  table count; never add re-export barrels. Domain orchestration, DTOs, cache/audit/logging, and transport errors stay
  in `@kobato/server`.
- `@kobato/server` never imports `@duckdb/node-api`, `@duckdbfan/drizzle-duckdb`, or `drizzle-orm` and never constructs
  SQL or touches native clients: it holds only opaque analytics handles and capabilities (`DuckDbEngine` / `engineOf`
  stay db-plane, including in server signatures). Diagnostics go through an injected `DuckDBLogger`.
- Upgrades move `drizzle-orm` / `drizzle-kit` together and re-run the migration contract tests. Raw integer `sql` fields
  in mapped selects need an explicit `.mapWith(Number)` — rc.6 decodes them as `bigint` on `node:sqlite`.
  `@duckdbfan/drizzle-duckdb`'s DuckDB 2.0 peer exception requires the real DuckDB suites on upgrades.
