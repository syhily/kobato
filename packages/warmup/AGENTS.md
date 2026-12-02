# @kobato/warmup

The route-warmup solution for the React Router framework-mode front-ends: the build-time Vite plugin that tiers the
client manifest and compiles the idle script, and the run-time half those front-ends mount — the artifact guard, the
server-side reader, and the nonce'd script component. Sayaka is the one consumer today; the workspace, cache-cold once
per session, mounts none. The plugin and the run time are one product package on purpose (the run-time half ships in
every consuming front-end, so it never met the tools criterion): the `warmup-manifest.json` artifact is a contract
between the package's own halves — the writer and the reader share one type definition and one guard, pinned end to end
by the contract test, never a duplicated shape on the two sides of the artifact file. The sdk is not its home: warmup is
a front-end build-performance concern, not part of the kit an application standing in front of kobato needs, and
`RouteWarmupScript`'s static import of `virtual:kobato-route-warmup` would break the build of any sdk consumer that does
not mount the plugin.

## Contract

- `routeWarmupPlugin(options)` takes the app's facts as data — `tier1Routes`, `tier2Prefixes`, `excludedChunkPatterns`,
  `idleSizeLimit?` — and knows no app: it parses the React Router client manifest (`client-manifest.ts`) itself,
  compiles its own idle-script entry (`idle-script-entry.ts`) into `virtual:kobato-route-warmup` — served empty in dev —
  and, after the server build, writes `warmup-manifest.json` (version 2) into the client assets: `entry` chunks, the
  flat `routes` tree with exclusion-filtered chunks, `tier1`, and `tier2`.
- The run-time half is the consuming app's to mount: `createWarmupManifestReader(assetsDir)` (`manifest-reader.ts`)
  answers the memoized guard-checked artifact and the per-pathname critical chunks over the artifact's route tree;
  `RouteWarmupScript` renders the compiled script with the chunk list injected at the sentinel and the CSP nonce. The
  app keeps what is app-shaped — the release-geometry resolution of the client assets beside its own server bundle, the
  dev-mode gate, the loader and layout wiring, and the tier facts in its `vite.config.ts`.
- The sentinel protocol is internal: the compiled script carries `CHUNKS_SENTINEL` (`protocol.ts`), the virtual module
  exports it beside the compiled script, and the plugin fails the build if the minifier drops it. `protocol.ts` also
  carries the artifact file name — the one constant both the writer and the reader import.
- A consuming app's `vite.config.ts` reaches the plugin through the package specifier (the exports keep explicit `.ts`
  wildcard targets so plain Node resolves the config chain); its `src/` reaches the run-time modules the same way. The
  `RouteWarmupScript` entry is the one exact export — the `.tsx` target beside the `.ts` wildcard.

## Commands

`pnpm test packages/warmup` — the `warmup-unit` Vitest project (the config anchors at the repository root, so filters
resolve from there). The package sits outside the coverage thresholds, like `@kobato/document`.
