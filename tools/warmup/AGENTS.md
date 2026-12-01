# @kobato/warmup

The route-warmup build tool: a self-contained Vite plugin for React Router framework-mode front-ends. It tiers the
client manifest into a warmup manifest and compiles the idle script that preloads tier-2 chunks in the browser's idle
time — anonymous visitors, a cold cache, a first navigation. Sayaka is its one consumer; the workspace, cache-cold once
per session, mounts none.

## Contract

- `routeWarmupPlugin(options)` takes the app's facts as data — `tier1Routes`, `tier2Prefixes`, `excludedChunkPatterns`,
  `idleSizeLimit?` — and knows no app: it parses the React Router client manifest (`manifest-*.js`,
  `src/client-manifest.ts`) itself, compiles its own idle-script entry (`src/idle-script-entry.ts`) into
  `virtual:kobato-route-warmup` — served empty in dev — and, after the server build, writes `warmup-manifest.json`
  (version 2) into the client assets: `entry` chunks, the flat `routes` tree with exclusion-filtered chunks, `tier1`,
  and `tier2`.
- `src/` is product-free: it imports `vite` and itself alone, so it may sit beside `@kobato/test` under `tools/` without
  touching the product graph. Product `src/` never imports this package — the consuming app's `vite.config.ts` and tests
  do; the run-time half (the v2 guard, the server reader over the assets, the sentinel injection, the nonce'd script
  component) is the app's. The artifact file is the whole contract between the two, pinned end to end by the consumer's
  integration test (`apps/sayaka/tests/it/vite/route-warmup.test.ts`).
- The sentinel protocol is internal: the compiled script carries `CHUNKS_SENTINEL` (`src/protocol.ts`), the virtual
  module exports it beside the compiled script, and the plugin fails the build if the minifier drops it.

## Commands

`pnpm test tools/warmup` — the `warmup-unit` Vitest project (the config anchors at the repository root, so filters
resolve from there).
