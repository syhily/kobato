# Tools umbrella conventions

`tools/` holds the development-support workspace packages. Nothing here ships in the product: the one package that used
to live here and does ship, `@kobato/fonts`, is a product package under `packages/fonts`.

- `test` — everything an in-process test needs (`tools/test/AGENTS.md`): PRODUCT-FREE, it depends on no product package
  and no other tools package.
- `pack` — build, release, and out-of-process tooling (`tools/pack/AGENTS.md`): the release pipeline, the release-suite
  entry scripts, the build-time Vite plugins and the front-end config factory, release automation, and two internal
  layers — `src/instance/` (everything that runs out of process) and `src/trace/`.
- `warmup` — the route-warmup build tool (`tools/warmup/AGENTS.md`): a self-contained, product-free Vite plugin for
  React Router framework-mode front-ends, taking the app's facts as data options and shipping nothing but its artifacts
  — the tiered `warmup-manifest.json` and the compiled idle script behind `virtual:kobato-route-warmup`.

## Boundary rules

- **Product src never depends on tools** — not even type-only (`apps/kobato/tests/arch/package-dag.test.ts`). Tools may
  depend on product packages (the driver reaches `@kobato/api/floor/settings` and `@kobato/api/floor/utils`), never the
  reverse.
- **No cycle of any kind** in the workspace dependency graph — `dependencies`, `devDependencies`,
  `optionalDependencies`, and `peerDependencies` edges together (`package-dag.test.ts` builds the graph from every
  workspace `package.json` and fails with the cycle printed). `pack` → `test` and `warmup` → `test` are the only
  directions between the tools packages, which is what lets every product package dev-depend on `@kobato/test`.
- Product **tests** import tools freely (`@kobato/test` for the in-process helpers, `@kobato/pack/instance/client` for
  the live-instance clients), declared in each package's devDependencies. Build-time configs reach `pack` through its
  package specifier.
- Tools packages declare every import in their own `package.json` and self-import through `@kobato/<name>/...`; their
  scripts run through `vite-node` from the repository root — an entry file's direct bare imports resolve against the
  root `node_modules`, so every EXTERNAL package an entry imports directly is a root devDependency (root `AGENTS.md`,
  Dependencies) — never plain `node`. `@kobato/test` and `@kobato/pack` keep explicit `.ts` export targets instead of
  the conditional wildcard: Vite's config loader externalizes every bare import of a `vite.config.ts`,
  `vitest.config.ts`, or Playwright config, so plain Node resolves that closure.
- Scripts anchor their output on the repository root — `REPO_ROOT` from `@kobato/test/repo-root`, or a project directory
  passed to a CLI after `cd`-ing to the root — never on the working directory a package script happens to run from.
