# @kobato/pack

Build and release tooling for the two-binary SEA distribution (`dist-sea/kobato` and `dist-sea/sayaka`, both from
`pnpm run sea:build`): the SEA pipeline, the build-time Vite plugins, the binary-suite entry scripts, and the
out-of-process `src/instance/` layer (`src/instance/AGENTS.md`) and `src/trace/` layer (`src/trace/AGENTS.md`). Nothing
here ships inside the product binaries. It depends on `@kobato/test` for its Vitest config; nothing under `@kobato/test`
imports it.

## Layout

- `src/sea/` — the SEA pipeline (`build.ts` drives the `SEA_BUNDLE` loop, asset discovery and embedding, injection,
  `check-bundle.ts`, smoke/probe) and the binary-suite entry scripts (`smoke.ts`, `e2e.ts`, `browser.ts`).
  `server-entry.ts` and `sayaka-entry.ts` are the two injected mains; sayaka's entry bootstrap (`sayaka-sea-cli.ts` +
  `sayaka-sea-vfs-fs-patch.ts`) is reached through the tools-internal relative specifier so the pipeline holds no
  dependency on the sayaka app. `src/release.ts` is the version sync and release preparation. `paths.ts` anchors the
  workspace's client build on the repository root — the same output the backend's `clientAssetsRoot()` finds beside its
  bundle.
- `src/vite/` — every build-time plugin and config helper behind the apps' Vite configs. BUILD code: only a
  `vite.config.ts` or a test of the plugin may import it, through `@kobato/pack/vite/*` — never a product `src/` module
  — and it never moves back into `packages/server/src/infra/`. The relative imports left under `src/` are the two
  injected mains' build-output entries and `sayaka-entry.ts`'s `./sayaka-sea-cli`.
  - `front-end-config.ts` is the one front-end config factory both React Router configs call: the shared plugin list
    with the application's own around it (`plugins.leading` / `plugins.trailing`), the `__APP_*__` defines from
    `readAppPackage(identityDir)` (default `apps/kobato`, the version source of truth), the chunk-size limits,
    `resolve.tsconfigPaths`, Vite's dev `server.warmup.clientFiles`, and `server.port`; the three app configs are each
    one call. `appOptimizeDeps(appDir)` reads the named app's dependency table — Vite pre-bundles only what the served
    app's root can resolve, so an unresolvable include is a per-entry warning at dev boot.
  - `hono-dev-host.ts` is the backend's dev host (`honoDevHost({ entry })` over `@hono/vite-dev-server`) and owns what
    both dev hosts share: the `globalThis` slot keyed by `Symbol.for('kobato.vite-dev-server')` (each app keeps an
    app-side `dev-server-ref.ts` that reads it), the `x-remote-*` request-header middleware, and `forceDevMode`. The
    backend host marks the process as a dev host before the entry loads (`markDevHost`, read by
    `@kobato/server/infra/dev-host-state` through its own copy of the key) and drops Vite's own `--config` / `-c` flag
    from `process.argv` — the kobato server reads the same flag for `kobato.config.json`, so under the dev host it must
    fall through to `KOBATO_CONFIG_FILE` or the cwd default. Both dev hosts load their entry through Vite's
    `ssrLoadModule` compat runner (`hmr: false`): neither server graph has an `import.meta.hot`, nothing under
    `packages/server/src` reads one, and a server-side edit re-evaluates on the next request.
  - `react-router-hono-server.ts` is sayaka's dev host — every request is served through its Hono app.
  - `route-warmup.ts` is the public site's route-warmup plugin, a build tool that takes the app's facts as options
    (`routeWarmupPlugin({ warmupEntry, tier1Routes, tier2Prefixes, excludedChunkPatterns, chunksSentinel, idleSizeLimit?, readClientManifest })`:
    it bundles the idle-script entry into the `virtual:kobato-route-warmup` module and, after the server build, tiers
    the client manifest into `warmup-manifest.json`). It knows no manifest format: the app hands in
    `readClientManifest(clientAssetsDir)`, returning an index — the route ids, the entry imports, and each route's
    chunks — over the same reader its server uses at request time. The plugin imports no app, and
    `apps/sayaka/tests/it/vite/route-warmup.test.ts` runs the real pair end to end.
- `vite.config.ts` is the SEA bundle config behind the `SEA_BUNDLE` loop: `root` is pinned to the repository root, a
  bare `vite` run from the package directory fails fast unless `SEA_BUNDLE` names a bundle, and the package scripts run
  through `vite-node` from the repository root (`cd ../.. && vite-node tools/pack/src/<script>.ts`) so vite-node never
  picks this config up. Per-app bundles land in per-app intermediates (`dist-sea/intermediates` vs
  `dist-sea/sayaka-intermediates`).

## Runtime shape

The production servers ship as Node.js SEAs (Node **26**, `"useVfs": true`): blob assets mount as a read-only VFS, the
injected ESM `main` runs from the mount root, and every asset key maps 1:1 to a VFS path under `import.meta.dirname`.
`dist-sea/kobato` embeds kobato's SPA, the drizzle migrations, the observability assets, the worker bundles, and the
natives; `dist-sea/sayaka` embeds only the public-site client build plus its manifest — sayaka has no natives to extract
and owns its SEA awareness in `apps/sayaka/src/server` (it may never import `@kobato/server`).

- Worker threads can neither start from nor see VFS paths (`ENOTDIR`) — the `eval:true` worker dispatch stays.
- Addons with companion libraries fail `ERR_DLOPEN_FAILED` from the private temp image — only the zstd-packed
  `natives/*` ride the `node:sea` getAsset channel and extract to a flat cache dir on first run, because `dlopen` needs
  real files. The blob stores everything else uncompressed; `manifest.json` rides raw as the codec/integrity registry.
- Async `fs.readv`/`fs.writev` crash on ANY fd under a mount — `packages/server/src/infra/sea/sea-vfs-fs-patch.ts`
  replaces both, installed by `sea-cli` AND `sea-bootstrap`; the sayaka binary installs its own entry-side copy from
  `sayaka-sea-cli`.
- **Node pin.** Toolchain pinned to 26.13.1 (`devEngines.runtime`); `build.ts` gates on >= 26.10.0 (earlier 26.x coerced
  a missing VFS dlopen flags argument to mode 0 — glibc rejects it, darwin tolerates it, so the linux CI smoke is the
  only detector). Capability matrix: `pnpm run sea:probe`.

## Bootstrap ordering (`mainFormat: "module"`)

No CJS prelude and no filesystem `import()` in the injected script. The kobato entry shim runs, in order: `zod/compile`
(so config-graph schemas compile on first parse) → `sea-cli.ts` (argv: `--version`/`--help` exit zero-side-effect;
`--smoke-*` probes bootstrap + run + exit) → `sea-bootstrap.ts` (the fs patch, then natives extraction

- `KOBATO_NATIVES_DIR` — MUST complete before the server graph, because sharp's platform detection runs at module
  evaluation) → the server graph. The sayaka entry shim runs the same shape with the pipeline-owned bootstrap:
  `zod/compile`, then `sayaka-sea-cli.ts` (fs patch + `--version`/`--help` exit — no `--smoke-*`, rollback, or doctor
  surface), then sayaka's built server graph; it has no native extraction.

## Bundles and natives

Vite builds four minified single-file bundles (`ssr.noExternal: true`): kobato's `server.mjs` (injected main),
`process-worker.mjs`, `smoke-worker.mjs`, and sayaka's `sayaka-server.mjs`. `check-bundle.ts` fails the build on
leftover external specifiers or uncovered `__APP_*__`/`__SEA_*__` identifiers, scanning each app's bundles against that
app's define table and external allowlist: kobato allows the two `@aws-sdk/signature-*` error-string mentions; sayaka
allows `@napi-rs/canvas` (jsdom's optional canvas require survives inside its own try/catch, the sanitize engine never
draws, and the split smoke proves the fallback on the real binary). The kobato server bundle CARRIES the OpenTelemetry
SDK and must never carry the browser RUM SDK.

Extraction writes exactly 6 files (8 on win32) into the FLAT `<cache>/natives-<manifest-hash>/`: rpath-patched
`sharp.node` + libvips, `skia.node`, rpath-patched `duckdb.node` + libduckdb, the self-contained `fonts.node`, and
win32-only `icudtl.dat` (missing = FATAL). `redirect-native-requires.ts` rewrites the natives' platform `require(...)`
sites to `nativeRequire` against the flat dir. `fonts.node` is staged from the workspace build of `@kobato/fonts`
(`pnpm --filter @kobato/fonts run build` must precede `sea:build`).

## Tests

`tests/unit/` runs under the `pack-unit` Vitest project; run with `pnpm test tools/pack` — the config anchors at the
REPOSITORY ROOT, so filters resolve from there. The tree is `tests/unit/` only, so it also holds the real-resource
suites beside the pure-logic ones: the SEA compression contract across the writer/reader seam, the sayaka VFS fs-patch
shapes, the `check-bundle` scanner, the inline-package-data rewrite against the INSTALLED packages, the installed native
platform specifiers, and the build-time plugins (the config factory's plugin order, the route-warmup plugin, and the dev
host's marker-before-entry guarantee through a real Vite dev server). Cross-package asset-key pins live in
`apps/kobato/tests/arch/`.

## Commands

- `pnpm run sea:build` → `dist-sea/kobato` + `dist-sea/sayaka` (each with a `.sha256` sidecar), each budgeted at 250 MB
  (`BINARY_MAX_BYTES`). Deliberately NOT UPX-compressed — do not re-add. `--build-sea` is the only injector — no
  postject; it needs an official **single-architecture** Node distribution, which the repository root's
  `devEngines.runtime` already is under pnpm; on darwin it ad-hoc re-signs the injected binary (`resignDarwinBinary` in
  `src/sea/inject.ts`).
- `pnpm run sea:smoke [kobato-binary]` — the deep managed smoke over the PAIR (`--external <sayaka-url>` runs only the
  public HTTP checks, `--binary-only` the service-free ones); `pnpm run sea:probe [node-binary]` — the VFS capability
  matrix (needs an official Node dist); `pnpm run sea:package rename|archive --target <target>` — the CI
  release-artifact packaging for both binaries (`rename` verifies both checksums first, `archive` tars and writes the
  sidecars).
- `pnpm run sea:e2e [kobato-binary]` / `sea:browser [kobato-binary]` / `test:browser` — the binary suites over the
  booted pair; `pnpm run split:smoke [--sea]` — the split perimeter smoke; `pnpm run sdk:smoke [--sea]` — kobato alone
  behind the reference front. What each boots and proves, and the binary-argument rules, are in
  `src/instance/AGENTS.md`.

## Delivery targets

linux-x64 / linux-arm64 / darwin-arm64 / win32-x64 / win32-arm64 via `.github/workflows/sea.yml`: every leg runs the
full managed smoke, e2e, and the browser journeys over the PAIR, and carries both binaries and both checksum sets.
develop pushes and PRs run only `build-verification`; `ci.yml` additionally gates PRs with `sea:build` + `sea:browser`.
On Windows the binaries carry `.exe`, the natives cache defaults to `%LOCALAPPDATA%\kobato`, and there is no SIGTERM
(service deployments wrap with WinSW/NSSM).

## Self-update & rollback

Bare-metal SEA deployments self-update from the admin shell; the pipeline lives in
`packages/server/src/domains/update/`. The restart MUST close the listen socket before spawning the detached
replacement. Gate: `isSea()`, linux x64/arm64, not containerized, writable binary directory, non-`-dev` build. Manual
rollback: `kobato rollback && systemctl restart <service>`; `kobato doctor [--json]` prints aggregated diagnostics.
