# Tools umbrella conventions

`tools/` holds the development-support workspace packages (`tools/<name>` ↔ `@kobato/<specifier>`). Nothing here ships
in the product (ADR-0011 §7): the one package that used to live here and does ship, `@kobato/fonts`, is a product
package under `packages/fonts`.

- `test` — everything an in-process test needs: Vitest fixtures/doubles, shared setup, the multi-package project
  definitions, `repo-root`, the Vitest base. PRODUCT-FREE: it depends on no product package and no other tools package.
- `pack` — build, release, and out-of-process tooling: the SEA pipeline, the binary-suite entry scripts, the build-time
  Vite plugins and the front-end config factory (`src/vite/`), release automation, plus two internal layers —
  `src/instance/` (everything that runs out of process: the live-instance driver, the process primitives, and the shared
  Playwright journey support, with `playwright.config.ts` at the package root) and `src/trace/` (the OpenObserve DEV
  container tooling). The instance layer depends on `@kobato/test` and may reach `@kobato/api/floor/settings` and
  `@kobato/api/floor/utils` to stage and drive a booted instance.

## Boundary rules

- **Product src never depends on tools** — not even type-only (`apps/kobato/tests/arch/package-dag.test.ts`). Tools may
  depend on product packages (`pack`'s instance layer reaches `@kobato/api/floor/settings` and `@kobato/api/floor/utils`
  for the driver; both layers reach the contract's floor vocabulary), never the reverse.
- **No cycle of any kind** in the workspace dependency graph — `dependencies`, `devDependencies`, and
  `optionalDependencies` edges together (`apps/kobato/tests/arch/package-dag.test.ts` builds the graph from every
  workspace `package.json` and fails with the cycle printed; pnpm's install stays warning-free). Every cycle is
  solvable: the one that used to exist (the settings package ⇄ `@kobato/test`) was dissolved by moving the
  product-reaching driver out of `@kobato/test`.
- `pack` → `test` is the only direction between the two tooling packages: `pack` takes `repo-root` and the Vitest base
  from `test`, and nothing under `test` imports `@kobato/pack` (pinned by the same test). `@kobato/test` imports no
  `@kobato/*` product package, which is what lets the floor package and every other product package dev-depend on it for
  its tests.
- Product **tests** import tools freely (`@kobato/test` for the in-process helpers, `@kobato/pack/instance/client` for
  the live-instance clients), declared in each package's devDependencies.
- Build-time configs reach `pack` through its package specifier (declared by the root, `apps/kobato`, and
  `apps/sayaka`).
- Tools packages declare every import in their own package.json and self-import through `@kobato/<name>/...`; their
  scripts run through `vite-node` from the repository root — an entry file's direct bare imports resolve against the
  root `node_modules`, so every EXTERNAL package an entry imports directly is a root devDependency (root `AGENTS.md`,
  Dependencies) — never plain `node`. `@kobato/test` and `@kobato/pack` keep explicit `.ts` export targets instead of
  the conditional wildcard: Vite's config loader externalizes every bare import of a `vite.config.ts`,
  `vitest.config.ts`, or Playwright config, so plain Node resolves that closure
  (`apps/kobato/tests/arch/package-dag.test.ts` walks it).
- Scripts anchor their output on the repository root — `REPO_ROOT` from `@kobato/test/repo-root`, or a project directory
  passed to a CLI after `cd`-ing to the root — never on the working directory a package script happens to run from.
