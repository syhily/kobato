# ADR-0011: Route warmup as a self-contained tool

- Status: accepted and implemented 2026-12-01.
- Date: 2026-12-01.
- Related: [ADR-0009](0009-optional-headless-frontends.md) §17 placed the plugin in `tools/pack/src/vite/` with the
  manifest reader handed in as an option, and §19 routed the plugin into sayaka's future repository. This record amends
  both: the plugin is its own tools package, and what travels at sayaka's exit is the dependency, not the files.

## Context

Route warmup had three homes: the Vite plugin in `@kobato/pack/vite/route-warmup` (one module among pack's build
plugins), and the run-time half in sayaka — the idle script, the entry, the sentinel, the parser, the component, the
server reader. The seams showed the strain of a tool living inside another tool:

- The plugin was not self-contained. It took the idle-script entry, the chunk sentinel, and — worst — the
  client-manifest reader as **function options** from the app, because pack may import no app and the manifest parser
  had to be shared with sayaka's request-time critical-chunk reader ("one reader, no drift"). Sayaka's `vite.config.ts`
  import chain carried app modules through relative `.ts` imports to keep Vite's config loader happy.
- The parser (React Router's `window.__reactRouterManifest=` format) sat in the app, so a request-time consumer forced
  the shared-code design — the tool could not own its domain knowledge.

## Decision

**`@kobato/warmup` (`tools/warmup/`) is a self-contained, product-free Vite plugin**, parallel to `pack` and `test`:

- It owns everything build-side: the React Router client-manifest parser, the tiering, the idle-script source and its
  compilation (its own entry, resolved beside the plugin), the sentinel protocol, and the virtual module
  (`virtual:kobato-route-warmup`, serving the compiled script and the sentinel — empty in dev).
- Its options are pure data — `tier1Routes`, `tier2Prefixes`, `excludedChunkPatterns`, `idleSizeLimit`. No app module,
  function, or constant crosses the boundary.
- Its `src/` imports `vite` and itself alone, so it stands beside `@kobato/test` without touching the product graph and
  keeps "nothing under tools/ ships in the product" true: only build artifacts do.

**The manifest becomes the contract.** The plugin writes `warmup-manifest.json` version 2 — entry chunks, a flat route
tree (`id`, `parentId`, `path`, `index`, pre-filtered `chunks`), `tier1`, `tier2`. Sayaka's run-time half stays sayaka's
(the guard, the server reader over the SEA VFS, the per-pathname critical-chunk matching over the artifact's route tree,
the sentinel injection, the nonce'd component) and no longer parses React Router's manifest at request time at all: the
manifest-format knowledge concentrates in the tool, exactly one copy. The drift risk of an artifact contract replaces
the shared-code guarantee, and `apps/sayaka/tests/it/vite/route-warmup.test.ts` pins it end to end — the real plugin
over a real client manifest, read back through the real server reader.

## Consequences

- Sayaka's `vite.config.ts` chain carries no app module — only package specifiers — so it stays loadable by Node's
  native config loader without relative-`.ts` adapters, and `src/` imports no tools package.
- The excluded-chunk patterns are declared once, in `vite.config.ts` as plugin options, and are baked into the artifact;
  sayaka's run time needs no pattern knowledge.
- A second React Router framework-mode front-end could adopt the tool by declaring the dependency and writing its own
  run-time half against the artifact — or the tool can be extracted for publication when sayaka leaves, which is a
  decision for that repository (ADR-0009 §19's "plugin moves into sayaka's repository" becomes "sayaka keeps the
  dependency or publishes the tool").
- The manifest format is now versioned surface between two packages: a bump is a coordinated change on both sides, loud
  in the integration test.
