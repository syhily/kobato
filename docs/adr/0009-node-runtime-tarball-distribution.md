# ADR-0009: Node-runtime tarball distribution

- Status: accepted
- Date: 2026-12-01

## Context

The deliverable was two Node.js single-executable applications (`dist-sea/kobato` at 217 MB, `dist-sea/sayaka` at 152
MB). Each embedded a Node 26 runtime and, because a SEA cannot load modules from an ordinary filesystem, a patch layer
that existed only for the SEA: the `useVfs` mount and its `fs.readv`/`writev` runtime replacement, zstd-packed natives
extracted to a cache directory on first run, a Vite plugin rewriting the native packages' `require` sites, `eval:true`
worker dispatch, the sentinel-fuse check, a dedicated single-file bundle configuration, and the bundle scanner. SEA
`useVfs` is experimental, every Node upgrade needed a capability probe, and the binaries had to be rebuilt for every
Node release.

The product's regular `pnpm run build` already produced what the runtime needs: a multi-file ESM server bundle, the
workspace SPA, sayaka's server and client builds. The native wrappers (`sharp`, `@napi-rs/canvas`, `@duckdb/node-api`)
bundle into the server bundle like any other dependency; what cannot be rebuilt from JavaScript is their platform
bindings. The remaining question was how to ship those binaries and the resources a build tree resolves through the
repository (migrations, observability assets).

Facts that decided the shape:

- The bindings keep their own rpaths, and the rpath geometry is load-bearing: `@img/sharp-<platform>`'s binding searches
  `$ORIGIN/../../sharp-libvips-<platform>/lib` (first candidate, identical on darwin and linux); `duckdb.node` searches
  `$ORIGIN`; the canvas binding has no rpath dependencies. A `natives/` tree that keeps those two relations — the sharp
  binding two levels deep, the libvips libraries under their original names at the root — needs no
  `patchelf`/`install_name_tool`, no vendor binary edits, no compression, and no extraction.
- Inside the wrappers the platform `require(...)` sites are not bundler edges: sharp's ESM loader calls a
  `createRequire` local, and duckdb's and canvas's CommonJS loaders keep their requires as runtime calls when the
  platform binding packages are externalized at the rolldown level. Every one of them flows through `Module._load` — one
  interception point for a locator.
- The literals those sites can issue across all platforms are a closed, enumerable set — the platform ladders plus the
  wasm/dev fallbacks — so a release scanner can allow exactly that set and nothing else.
- Node 26's `zlib` zip API is experimental (every call warns); the tar container is small enough to read and write in
  process over `node:zlib`'s gzip with no dependency.
- sayaka's client-asset root and warmup manifest depend only on `server/` and `client/` being siblings — the geometry of
  `apps/sayaka/build/` — so sayaka needs no distribution awareness at all.
- The kobato CLI (`--version`, `--help`, `doctor`, `rollback`) must run before the server graph evaluates: the config
  module creates the config file and exits on an invalid one at import time.

## Decision

**The deliverable is a tarball per app and target, run by the user's Node.js.**

- `pnpm run dist:build` stages each app into `dist/stage/<app>/` and writes `dist/<app>-<platform>-<arch>.tar.gz` with a
  `.sha256` sidecar. The kobato tarball is about 55 MB (darwin-x64, Linux comparable), sayaka's about 3 MB; each is
  budgeted at 96 MB (`TARBALL_MAX_BYTES`). Targets: `linux-x64` and `linux-arm64`, built on the matching runner because
  pnpm installs the runner's native platform packages.
- **The kobato release layout** (top-level directory `kobato-<version>/`): `manifest.json` (`layout: 'kobato-release'`,
  `app`, `version`, `target`, `minNodeVersion`, every file's sha256 and size), `package.json` (`type: module`),
  `server/{cli.js,index.js,assets/*,process-worker.js}` (the backend bundle with the native wrappers' JavaScript bundled
  in), `client/` (the workspace SPA), `drizzle/` (both engines' migrations), `observability/` (the VRL and the
  dashboards), `natives/` (the dynamic libraries only — no `node_modules` in the release), `bin/kobato`,
  `scripts/{install.sh,uninstall.sh}`, `systemd/kobato.service`, `LICENSE`, `DEPLOYMENT.md`. The sayaka release is
  `apps/sayaka/build/` (`server/` + `client/`) plus the manifest, the launcher, the scripts, its unit, the licence, and
  the manual.
- **The natives tree is dynamic libraries routed by one table.** `tools/pack/src/dist/natives.ts` stages
  `sharp/lib/sharp.node` (two levels deep so the rpath resolves), `sharp-libvips-<platform>/lib/*` under their original
  names, `canvas.node`, `duckdb/duckdb.node` with its companion library, and `fonts.node`; the file paths come from
  `releaseNativeBindingRoutes()` in `packages/server/src/infra/distribution/native-bindings.ts`, which also enumerates
  the full cross-platform specifier set (`NATIVE_BINDING_SPECIFIERS`). At runtime
  `packages/server/src/infra/distribution/native-require.ts` installs a `Module._load` locator: in a release it maps the
  current platform's binding specifiers (and `@kobato/fonts/fonts.node`) to absolute paths under `natives/`; outside a
  release it resolves them beside the installed wrapper packages, so the dev tree and the `build/server` node build work
  unchanged. Unlisted specifiers pass through untouched, preserving the wrappers' own fallback ladders and error
  messages. The composition entries (`start-kobato`, the CLI, the image worker) import the locator before any wrapper —
  pinned by `apps/kobato/tests/arch/native-binding-load-order.test.ts`. `check-release.ts` allows exactly the builtins,
  the per-app externals, and `NATIVE_BINDING_SPECIFIERS` — a binding literal outside the table fails the build.
- **The layout is one contract.** `RELEASE_LAYOUT` and the manifest schema live in
  `packages/server/src/infra/distribution/layout.ts`; the packaging pipeline writes that layout and every runtime reader
  takes its paths from the same module (`apps/kobato/tests/arch/distribution-layout.test.ts`). `releaseDir()` finds the
  release from `process.argv[1]` — two levels up, the first `manifest.json` decides — and returns `null` outside a
  release; `releaseResource(...)` is the readers' one seam (client root, migrations root, observability assets, the
  worker). `import.meta.dirname` is deliberately not used: it depends on which chunk a module lands in.
- **The CLI is an entry of its own.** `apps/kobato/src/cli.ts` handles `--version`, `--help`, `doctor [--json]`,
  `rollback`, and the smoke probes through dynamic imports, and otherwise `await import('@/server')`. The backend bundle
  has two entries (`index` from `src/server.ts`, `cli` from `src/cli.ts`); `pnpm start` runs `build/server/cli.js`.
  `doctor` reports the Node floor, the release integrity (every manifest hash), the native libraries, the Intl data of
  the running Node, the config validation, and the self-update gate.
- **Self-update downloads the tarball.** `domains/update/pipeline.ts` fetches `kobato-<platform>-<arch>.tar.gz` and its
  sidecar, verifies the archive hash, extracts it with the in-process ustar reader (`infra/distribution/tarball.ts`:
  paths, entry types, sizes, and limits validated; symlinks and pax entries rejected) into `<root>/releases/.staging-*`,
  verifies every file against the manifest, checks the target, and activates it through the release store: `rename` into
  `releases/kobato-<version>`, an atomic `current` symlink switch, a `.previous` record, and pruning to the three most
  recently activated releases — the activation time is stamped on the release directory on both sides, so the fixed 1980
  archive mtime never decides the order, and the recorded previous is always kept. `rollback` switches `current` back.
  The gate admits a managed Linux x64/arm64 release (`releases/<name>` with `current` pointing at it) that is not
  containerized, has a writable store, and is not a `-dev` build.
- **Restart.** The unit `install.sh` writes sets `KOBATO_SERVICES=kobato.service`; after activation kobato runs
  `systemctl restart` (through `sudo -n` as the service user, allowed by a sudoers rule for exactly that command) and
  shuts down. When systemd refuses, it still shuts down and lets the unit's `Restart=always` start the new release — it
  never respawns in process under a unit, because that child would share the unit's cgroup and race the restart. Only a
  managed release running outside any unit respawns `<root>/current/server/cli.js` detached.
- **Installation is scripted.** `scripts/install.sh` (POSIX sh, root) checks the Node floor from the manifest, installs
  the release under `/opt/<app>/releases/<app>-<version>`, switches `/opt/<app>/current` (recording `.previous`), links
  `/usr/local/bin/<app>`, writes `/etc/kobato/kobato.config.json` with generated secrets on first install or
  `/etc/sayaka/sayaka.env`, renders the systemd unit with the absolute `node` path, installs the sudoers rule for
  kobato, and enables and restarts the service; re-running it from a newer release upgrades. `scripts/uninstall.sh`
  reverses it and keeps configuration and data unless `--purge`.
- **The tar container is written and read in process** (`tools/pack/src/dist/tarball.ts`, ustar with a fixed mtime,
  sorted entries, and modes; `infra/distribution/tarball.ts` on the reader side) — no dependency, no experimental API.
  The archive is byte-identical for the same input.
- **Node floor.** `MIN_NODE_VERSION` is `26.0.0` — written into `engines`, the manifest, the installer's check, and
  `doctor`. Only the Node the CI runners use is exercised; lower 26.x is declared, not tested.

**Rejected:**

- **Keeping the SEA and embedding less.** Every patch the mount needed stayed, and Node upgrades kept requiring a
  rebuild and a probe.
- **One tarball for both apps.** Rejected in review: kobato and sayaka stay independently deliverable (sayaka leaves for
  its own repository), each with its own install script; sayaka has no self-update and is upgraded by running the new
  release's `install.sh`.
- **A zip archive.** Node's only built-in zip API is experimental; a dependency would have been the alternative. The
  tar.gz container needs neither, and keeps the release asset names the updater already used.
- **`pnpm deploy` for the natives.** The apps declare every bundleable dependency as a devDependency, so a production
  deploy yields nothing; the staging (`tools/pack/src/dist/natives.ts`) resolves the binding packages beside their
  wrappers in the installed tree and fails on a missing platform package or a missing route.
- **`NODE_PATH` or a renamed package tree for the natives.** Recreates package structure and loader stubs under another
  name, and `require.resolve` paths the wrappers do not use.
- **Rewriting the binaries' rpaths (`patchelf`/`install_name_tool`).** Edits vendor binaries, needs platform tools on
  the build host, and breaks upstream hash traceability.
- **`DYLD_LIBRARY_PATH`/`LD_LIBRARY_PATH`.** Process-startup environment on glibc, stripped by SIP in some macOS
  contexts — not controllable from inside the server.
- **The `import.meta.dirname` release root.** It moves with code splitting; the entry path does not.

## Consequences

- Node.js 26+ becomes a runtime requirement of the deployment; the install script checks it and `doctor` reports it. The
  release no longer needs rebuilding for a Node upgrade.
- The release directory is readable as what it is — a bundle, resources, and binaries — with no package manager shape
  and no `node_modules`: no cache directory, no `KOBATO_CACHE_DIR` or `KOBATO_NATIVES_DIR`, no first-run extraction.
  `doctor --json` verifies the installation by the manifest hashes, binaries included.
- The wrapper JavaScript (sharp's dist, canvas's loaders, the DuckDB API, `semver`, `detect-libc`, `@img/colour`) moves
  into the server bundle and is covered by the same bundle scanner as the rest of the backend. A dependency upgrade that
  adds a platform to a wrapper's binding ladder fails `check-release` until the platform table in `native-bindings.ts`
  grows — a deliberate, visible step.
- The natives tree carries no upstream `LICENSE` files; the release-level licence remains the only one. Redistributors
  with stricter attribution needs must add them back beside the binaries.
- kobato's admin-console self-update replaces the whole release (both apps are not coupled: sayaka is upgraded by its
  own installer). An ad-hoc unpacked release runs and reports `update.gate.notManaged`.
- The glibc baseline of the prebuilt native libraries follows sharp and DuckDB; `fonts.node` is compiled on the CI
  runner (Ubuntu 24.04) and links its glibc.
- Everything the SEA layer introduced is gone: the VFS mount, the fs patches (both copies), `extractNatives`, the
  native-require redirect, the SEA Vite configuration, `check-bundle`, the capability probe, and the SEA entry shims.
  sayaka is untouched by the natives design: it externalizes `@napi-rs/canvas` only for jsdom's optional canvas
  integration, ships no natives, and degrades when the binding is absent.
