# Infra conventions

`packages/server/src/infra/` holds technical primitives with zero business knowledge: it imports nothing from
`domains/`, `http/`, or `render/`, nothing from `react-router` (no infra module ever names a router type), and must not
name a persistence table, a settings-section field, or a task-domain noun — searchable post text, visibility gates,
site-origin derivation, and Webmention headers live in `domains/`. There is no `infra/hono/`: the workspace SPA is
served by the package's own Hono app (`http/kobato-app.ts`), the backend's dev host plugin lives in
`tools/pack/src/vite/hono-dev-host.ts`, and the static-asset cache middleware is `http/middlewares/cache.ts`. Build-time
Vite plugins are NOT infra — never import a tool package from here. `sea/` owns the SEA runtime (CLI/bootstrap, VFS
reads/patches, natives, rollback, self-update gate).

- Paths: `db/paths.ts` resolves validated config into both engines' paths and `data-paths.ts` is its non-database twin;
  the engines themselves open in `@kobato/db`. `__setEnginePathsForTests` pins both for a test file.
- `lifecycle.ts` installs the process-level `unhandledRejection` handler — streamed loader promises require it; do not
  remove it. `restartServer` re-binds through `http/listener.ts`.
- `dev-host-state.ts` is the run-once state store of the backend dev host: a `globalThis` record behind
  `Symbol.for('kobato.server.dev-host-state')`, present only when `honoDevHost` marked the process (the marker slot is
  set before the entry loads, so module-level guards evaluate before `startKobato` runs). Guards read and write flags
  and carried values (the `ManagedEngine` handles, the job registry's entries, the scheduler's job list, the GeoIP
  reader promise). A module whose re-evaluation would duplicate a process-level resource registers its cleanup through
  `onDevHostDispose(key, dispose)` — the key is the module's path under `packages/server/src/` — so the previous
  evaluation's callback runs first (the trace runtime is stopped and a fresh one started, never leaked; the worker pool
  is stopped so the new evaluation's code spawns the next one). It is the one carrier: no module under
  `packages/server/src` reads `import.meta.hot` (pinned by `apps/kobato/tests/arch/server-layers.test.ts`) — both dev
  hosts load the graph with `hmr: false`, so a `hot.dispose` registration would be dead everywhere. Outside the dev host
  the store is `undefined` and every guard is inert.
- `http/listener.ts` is the one `@hono/node-server` `serve()` call site: `listenHono` binds on the configured host and
  port with `overrideGlobalObjects: false` and `serverOptions: HTTP_SERVER_OPTIONS`
  (`@kobato/api/floor/utils/http-server-options`, the one source both Kobato listeners share — the request deadline is
  the `requestTimeout` middleware's, so Node's own stays off). `listenKobato` and `restartServer` both serve through it
  — never a second `serve()` options shape.

## Email rendering (`infra/email/`)

Email markup carries no `class` and no JSX `style` object: every declaration lives in the stylesheet carrier
`templates/styles/email.css.ts` (a CSS text interpolating the token module), which `render.tsx` parses once at module
init and fails fast on drift. Elements carry typed markers the `render()` inliner resolves into the `style` attribute:
`data-email-rule="text title"` (base rule plus caller rule, spread-merge semantics) through the `emailRule` prop, and
`data-email-dark="card cta-text"` for the dark-mode overrides inside the stylesheet's
`@media (prefers-color-scheme: dark)` block, through the `dark` prop. Light-mode markup and the `style` attribute bytes
are the inliner's contract; an unknown rule or dark name throws at render time.

## Config file

- `kobato.config.json` is auto-created with defaults when missing. `CONFIG_TABLE` maps nested config paths to Zod
  schemas; consumers read the validated `serverConfig` export. Env var names derive by convention (`__` join →
  `storage__database`); precedence is schema defaults < config file < env vars, and `security.trustedProxies` rejects
  `0.0.0.0/0`.
- `VITEST=true` without `--config` → env-only, zero filesystem access. Tooling that spawns the binary MUST pass
  `--config <tempDir>/…`.
- Adding a config value: `CONFIG_TABLE` row → `kobato.config.example.json` → coverage in
  `packages/server/tests/unit/server/infra/config.test.ts`.
- Observability has ONE configuration source, the `observability` admin settings section — nothing in
  `kobato.config.json` configures it. `trace/config.ts` validates endpoint security (plain HTTP only for loopback or
  private IP literals), then safely disables the affected pipeline.

## SEA runtime rules

- Import native packages through their owning packages — `sharp` and `@napi-rs/canvas` directly, the DuckDB engine
  through `@kobato/db/duckdb/self-check`; server code never imports `@duckdb/node-api` itself. The font-slicing addon is
  the one workspace native, loaded through `nativeRequire(FONTS_ADDON_SPEC)` — a specifier string, never a static
  import.
- A `requireExternal('sharp' | …)` call site hides the package from the bundler and crashes under SEA (`requireExternal`
  remains only as `nativeRequire`'s resolver) — banned by the boundaries contract test.
- SEA-safe file reads go through `seaAssetPath` (raw assets, main thread only) or `getEmbeddedAsset` (packed
  `natives/*`, worker-safe). Never `seaAssetPath` a `natives/*` key — it throws on zstd bytes.
- Embedded asset keys are owned by `packages/server/src/infra/sea/sea-assets.ts`; never hardcode one. A new resource
  type goes into `tools/pack/src/sea/assets.ts` AND is read through the sea helpers with a non-SEA fallback.
