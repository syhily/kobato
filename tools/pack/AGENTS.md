# @kobato/pack

Build and release tooling for the two Node-runtime release tarballs (`dist/kobato-<target>.tar.gz` and
`dist/sayaka-<target>.tar.gz`, both from `pnpm run dist:build`): the release pipeline, the build-time Vite plugins, the
release-suite entry scripts, and the out-of-process `src/instance/` layer (`src/instance/AGENTS.md`) and `src/trace/`
layer (`src/trace/AGENTS.md`). Nothing here ships inside the releases. It depends on `@kobato/test` for its Vitest
config; nothing under `@kobato/test` imports it.

## Layout

- `src/dist/` — the release pipeline. `build.ts` (the `dist:build` entry: `pnpm run build`, stage each app, stage the
  natives, write the manifest, check the bundles, write the tarballs and their `.sha256` sidecars, enforce
  `TARBALL_MAX_BYTES`), `natives.ts` (stages the dynamic libraries only into `natives/`, at the paths
  `@kobato/server/infra/distribution/native-bindings` routes to: the sharp binding at `sharp/lib/sharp.node` two levels
  deep so its `$ORIGIN/../../sharp-libvips-<platform>/lib` rpath resolves the staged libvips libraries, the canvas
  binding as `canvas.node`, the duckdb binding and its companion library under `duckdb/`, and the fonts addon; resolved
  beside each wrapper package in the installed tree; fails on a missing platform package or a missing route),
  `tarball.ts` (the in-process ustar writer: fixed mtime, sorted entries, modes), `manifest.ts` (per-file sha256),
  `check-release.ts` (the bundle scanner: every relative import must resolve to a shipped file, bare specifiers must be
  builtins or the per-app externals, no browser telemetry, no `import.meta.env`, no undefined `__APP_*__`/`__SEA_*__`),
  `payload/` (the static launchers, the install and uninstall scripts, the systemd units — copied verbatim),
  `payload.ts`, `paths.ts`, `budget.ts`, `exec.ts`, `sources.ts` (the suites' `[kobato] [sayaka]` release-dir-or-tarball
  arguments), and the suite entries `smoke.ts`, `e2e.ts` (+ `install-leg.ts`, the systemd install → upgrade → rollback →
  uninstall leg), `browser.ts`. `src/release.ts` is the version sync and release preparation.
  `src/workspace-packages.ts` lists the workspace.
- `src/vite/` — every build-time plugin and config helper behind the apps' Vite configs. BUILD code: only a
  `vite.config.ts` or a test of the plugin may import it, through `@kobato/pack/vite/*` — never a product `src/` module.
  - `front-end-config.ts` is the one front-end config factory both React Router configs call: the shared plugin list
    with the application's own around it (`plugins.leading` / `plugins.trailing`), the `__APP_*__` defines from
    `readAppPackage(identityDir)` (default `apps/kobato`, the version source of truth), the chunk-size limits,
    `resolve.tsconfigPaths`, Vite's dev `server.warmup.clientFiles`, and `server.port`; the three app configs are each
    one call. `appOptimizeDeps(appDir)` reads the named app's dependency table — Vite pre-bundles only what the served
    app's root can resolve, so an unresolvable include is a per-entry warning at dev boot. `inline-package-data.ts`
    stubs jsdom's `require.resolve('./xhr-sync-worker.js')` so the bundled sanitize engine never carries a dangling
    relative require.
  - `hono-dev-host.ts` is kobato's dev host (`honoDevHost({ entry, exclude? })` over `@hono/vite-dev-server`, serve
    only) and owns what both dev hosts share: the `globalThis` slot keyed by `Symbol.for('kobato.vite-dev-server')`
    (each app keeps an app-side `dev-server-ref.ts` that reads it), the `x-remote-*` request-header middleware, and
    `forceDevMode`. It is a pre-middleware: every request but Vite's own module paths and the app's `exclude` patterns
    reaches the Hono app first — kobato's `vite.config.ts` excludes `/` and `/admin/*` so the workspace SPA passes to
    Vite and React Router in the same server. The host marks the process as a dev host before the entry loads
    (`markDevHost`, read by `@kobato/server/infra/dev-host-state` through its own copy of the key) and drops Vite's own
    `--config` / `-c` flag from `process.argv` — the kobato server reads the same flag for `kobato.config.json`, so
    under the dev host it must fall through to `KOBATO_CONFIG_FILE` or the cwd default. Both dev hosts load their entry
    through Vite's `ssrLoadModule` compat runner (`hmr: false`): neither server graph has an `import.meta.hot`, nothing
    under `packages/server/src` reads one, and a server-side edit re-evaluates on the next request.
  - `react-router-hono-server.ts` is sayaka's dev host — every request is served through its Hono app.
- Package scripts run through `vite-node` from the repository root (`cd ../.. && vite-node tools/pack/src/<script>.ts`);
  an entry file's direct bare imports resolve against the root `node_modules`, so entries reach externals through
  non-entry modules.

## Release shape

The releases run on the user's Node.js (`MIN_NODE_VERSION`, 26.0.0) and are built on the delivery target's own
architecture — pnpm installs the runner's native platform packages. The layout is the contract
`packages/server/src/infra/distribution/layout.ts` owns (`RELEASE_LAYOUT`, the manifest schema): the pipeline writes it,
the runtime reads it, and `apps/kobato/tests/arch/distribution-layout.test.ts` pins both sides.
`pnpm --filter @kobato/fonts run build` must precede `dist:build` (the addon is staged from the workspace package).

- A kobato release: `manifest.json`, `package.json` (`type: module`), `server/` (the backend bundle with the native
  wrappers' JavaScript bundled in and their binding `require` sites left as runtime calls), `client/`, `drizzle/`,
  `observability/`, `natives/` (the dynamic libraries only), `bin/kobato`, `scripts/{install.sh,uninstall.sh}`,
  `systemd/kobato.service`, `LICENSE`, `DEPLOYMENT.md`. A sayaka release is `apps/sayaka/build/` plus the manifest,
  `bin/sayaka`, the scripts, its unit, the licence, and the manual.
- The tarball's top-level directory is `<app>-<version>`; the archive is ustar + gzip written in process and is
  byte-identical for the same input. The updater reads it with `@kobato/server/infra/distribution/tarball`.
- `payload/scripts/{install,uninstall}.sh` are `/bin/sh` scripts for systemd hosts (GNU coreutils), read `manifest.json`
  for the app, version, and Node floor, and name the store the server opens (`releases/`, `current`, `.previous`) — pin
  those literals against `RELEASE_STORE`. `install.sh` records `.previous` before it switches `current` with `ln -sfn`,
  keeps the newest `KEEP_RELEASES` releases, renders the unit through `node` (no `sed`), and hands the kobato release
  store to the service user so self-update can prune it. The launchers resolve `$0` through symlink chains, so
  `/usr/local/bin/<app>` → `<prefix>/bin/<app>` → `current/bin/<app>` finds the release.

## Tests

`tests/unit/` runs under the `pack-unit` Vitest project; run with `pnpm test tools/pack` — the config anchors at the
REPOSITORY ROOT, so filters resolve from there. `tests/unit/dist/` covers the pipeline (the tarball writer against the
server's reader and the system `tar`, the staged natives against the route table, the manifest, the scanner, the
payload's static pins); `tests/unit/vite/` the build-time plugins (the config factory's plugin order and the dev host's
marker-before-entry guarantee through a real Vite dev server); `tests/unit/trace/` the OpenObserve tooling.

## Commands

- `pnpm run dist:build [-- --skip-build]` → `dist/kobato-<target>.tar.gz` + `dist/sayaka-<target>.tar.gz`, each with a
  `.sha256` sidecar, each budgeted at 96 MB (`TARBALL_MAX_BYTES`).
- `pnpm run dist:smoke [kobato-release] [sayaka-release]` — unpacks the tarballs (or takes release directories), checks
  the sidecars and the budget, runs the launchers, `doctor --json`, the native/worker/Intl probes, and the managed pair
  (`--service-free` runs only the first half, `--external <sayaka-url>` only the public HTTP checks).
- `pnpm run dist:e2e [kobato-release] [sayaka-release]` / `dist:browser` / `test:browser` — the suites over the booted
  pair; `dist:e2e` ends with the systemd install leg where the host allows it. `pnpm run split:smoke` and
  `pnpm run sdk:smoke` boot the node builds under `apps/*/build/server` instead. What each boots and proves is in
  `src/instance/AGENTS.md`.

## Delivery targets

linux-x64 / linux-arm64 via `.github/workflows/release.yml`: every leg runs `dist:build`, `dist:smoke`, `dist:e2e`, and
the browser journeys over the tarballs; develop pushes and PRs run only `build-verification`; `ci.yml` additionally
gates PRs with the same chain. The pipeline itself is platform-independent (a darwin tarball builds and smokes locally);
the install scripts are Linux + systemd.

## Self-update & rollback

Managed installations (installed through `install.sh`) self-update from the admin shell; the pipeline lives in
`packages/server/src/domains/update/` over `infra/distribution/{tarball,release-store,restart}`. The restart MUST close
the listen socket before the replacement starts. Gate: a managed release, linux x64/arm64, not containerized, writable
store, non-`-dev` build. Manual rollback: `kobato rollback && systemctl restart kobato`; `kobato doctor [--json]` prints
aggregated diagnostics.
