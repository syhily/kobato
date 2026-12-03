# Project conventions

## Workspace

pnpm monorepo with three top-level code roots (`docs/` holds prose, gitignored `data/` holds runtime state):

- `apps/` — the deployables. `kobato` is the backend and the workspace in one app: `src/server.ts` boots the
  `@kobato/server` API app through `startKobato({ mount })` and mounts the workspace shell from `src/server/workspace/`;
  the workspace is a React Router 8 SPA under `/admin/`, built as `build/workspace/client` by `vite.config.ts`, the
  backend bundle as `build/server/index.js` by the same file's `vite build --ssr` branch, neither build writing into the
  other's directory. `sayaka` is the public front-end (React Router 8 SSR) on its way to its own repository; it reaches
  kobato only through `@kobato/sdk`, `@kobato/api`, and the shared warmup package. `inkling-demo` is the editor
  playground (`pnpm demo`, port 4323).
- `packages/` — the product packages (`packages/AGENTS.md` is the umbrella). Two are public and will be published: `api`
  (the contract and the wire vocabulary — it depends on no kobato package and no framework, not even as a type) and
  `sdk` (the kit for an application standing in front of kobato: the perimeter, the browser assembly, the rendered
  cards, the testing kit — it depends on `api` alone). The rest are private: `document` (the stored document model the
  backend and the editor both stand on), `server`, `db`, `inkling` (the editor), `fonts` (the Rust addon, reached only
  through `nativeRequire` with a specifier string, never an import), and `warmup` (the route-warmup plugin and run time
  the React Router front-ends share). The workspace's design system is the app's own (`apps/kobato/src/ui/design/`), not
  a package.
- `tools/` — dev support that never ships: `test` (everything an in-process test needs; it depends on no product
  package), `pack` (the release pipeline, the Vite plugins, the release scripts, the out-of-process `instance/` layer,
  and `trace/`). Product `src/` never imports a tools package; the tools packages point at `@kobato/test` alone among
  themselves, and the workspace dependency graph has no cycle of any kind
  (`apps/kobato/tests/arch/package-dag.test.ts`).

Package shape: `package.json`, `AGENTS.md` (required), `src/`, `tests/` mirroring `src/`, config files at the package
root (`drizzle/` for db). Naming is pinned by `apps/kobato/tests/arch/structure-conventions.test.ts`: `kebab-case.ts`
modules, `PascalCase.tsx` components, `use-kebab-case.ts(x)` hooks, `*-context.tsx` contexts, `*.controller.ts`
controllers; entity directories plural, mass nouns singular; no `index.ts` barrels and no re-exports (the exceptions are
inkling's public barrel and the Playwright `fixtures.ts` re-export of `expect`; the `server`, `api`, `db`, and `sdk`
source trees are pinned re-export-free there); a new directory needs three or more sibling modules or a documented
layer.

Runtime facts:

- `pnpm dev` / `pnpm start` run with cwd at the repository root (cwd-anchored `kobato.config.json` / `./data`);
  build-time code anchors paths on `import.meta.url` or the repository root, never `process.cwd()`, and the backend
  finds the workspace's client build beside its own bundle (`clientAssetsRoot()`), never through the working directory.
- Dev is two commands: `pnpm dev` (kobato on `127.0.0.1:4321` — ONE Vite dev server from `apps/kobato/vite.config.ts`:
  the React Router workspace SPA with hot reload, and the Hono API through `honoDevHost`, which passes only the SPA's
  own paths (`/` and `/admin/*`) to Vite), and `pnpm dev:public` (sayaka on 4322, forwarding to kobato's origin;
  `SAYAKA_KOBATO_RPC_URL` points it elsewhere).
- Distribution is a pair of Node-runtime release tarballs from `pnpm run dist:build`:
  `dist/kobato-<platform>-<arch>.tar.gz` (the backend + the workspace SPA + the `natives/` dynamic libraries + install
  scripts) and `dist/sayaka-<platform>-<arch>.tar.gz`, each with a `.sha256` sidecar; the layout contract is
  `packages/server/src/infra/distribution/layout.ts`, the Node floor is `MIN_NODE_VERSION` (26.0.0), and runtime config
  is `kobato.config.json` (`CONFIG_TABLE`). `apps/kobato/package.json` is the version source of truth
  (`pnpm version:sync` repairs drift).
- Tailwind: exactly one compile per surface — the ownership contract is `apps/kobato/src/styles/AGENTS.md`.

## Documentation

- The root `README.md` is the repository's only README (vendored `.agents/skills/` payloads excepted); every other
  directory documents itself in `AGENTS.md`.
- Keep every AGENTS.md lean: contract, invariants, enforcing commands — never what a reader can discover from the tree
  (file lists, signatures, module inventories). Nested `src/**/AGENTS.md` is reserved for large internal layers; docs
  load additively.
- Decisions and their rationale live in `docs/adr/`; an AGENTS.md states conventions as present facts and carries no ADR
  citations.

## Comments

Source carries no comments except tool directives (`@ts-expect-error` with a description, `/// <reference>`, `oxlint-*`
/ `eslint-*` suppressions, `oxfmt-ignore`, `@vitest-environment`, `c8 ignore`, `@deprecated`) and third-party license
and attribution notices. A comment describes the present, never a past state of the tree
(`apps/kobato/tests/arch/comment-hygiene.test.ts`).

## Import conventions

- All imports are absolute and module specifiers omit `.ts`/`.tsx`. A workspace package resolves through its own
  `package.json` `exports` — the one mechanism for the type checker, Vite, Vitest, and vite-node; the root
  `tsconfig.base.json` carries no `paths`.
- Each app's `tsconfig.json` owns its aliases — source as `@/...`, test helpers as `@tests/...` — so `@/...` always
  means the importing app. Everything else is `@kobato/<package>/...`; a package imports itself through its own
  specifier. Source never imports another package's `tests/` tree: the one sanctioned seam is
  `@kobato/<owner>/tests/utils/<name>` (`tools/test/AGENTS.md` holds the registry).
- A wildcard export over a code tree is the conditional `{ types: ["./*.ts", "./*.tsx"], default: "./*" }`, and a
  directory entry landing on an `index.ts` names it. `@kobato/api` and the tools packages keep explicit `.ts` targets
  because Vite's config loader hands their graphs to plain Node.
- No relative specifiers in source or tests. Exceptions: React Router's generated `./+types/*`; generated probe
  JavaScript; and import-scanner fixtures.
- Only the kobato app and the demo compose the editor through `@kobato/inkling/<path>`; the backend reaches the stored
  document model through `@kobato/document`, never the editor, and the rendered cards a front-end hydrates are the
  sdk's.

## Layering

Dependency declarations are the enforcement; the graphs are pinned by the arch tests in `apps/kobato/tests/arch/`
(`package-dag.test.ts` for every declared edge and `src/` target, `public-packages-manifest.test.ts` for the two public
manifests). Package composition rules live in each package's own `AGENTS.md`.

- The direction graph (`packages/AGENTS.md` holds the table): `api` → no kobato package; `sdk`, `document`, `warmup` →
  `api`; `db` → `api`, `document`; `server` → `api`, `db`, `document`; `inkling` → `api`, `sdk`, `document`;
  `apps/kobato` → all of them; `apps/sayaka` → `api`, `sdk`, `warmup`; `apps/inkling-demo` → `inkling`, `sdk`,
  `document`, `api`. `server`, `db`, and `fonts` are mounted only by `apps/kobato`, its tests, and the tools.
- One placement rule: a module goes to `api` — beside the vocabulary it belongs to — when both sides of the wire execute
  it or it is a pure derivation over the wire's vocabulary; to `sdk` when only the front side needs it; to `server` when
  only the backend needs it (`db` for persistence); to the one application that needs it; and to the side that owns the
  build pipeline for build-time identity and distribution contracts. A compile-time global (`__APP_*__`) is never read
  by a published package.
- The public packages publish a truthful manifest: runtime imports under `dependencies`, the frameworks that must stay
  one copy in the consumer under `peerDependencies`, `files: ["src"]`.
- `@kobato/server` knows no workspace: `createKobatoApp({ mount, installGate, cookieExemptPrefixes })` builds the API
  app and hands it to `mount`, and the workspace shell is the app's. `bootstrap/start-kobato` is the server's
  composition root — nothing inside the package imports it — and the app reaches the package through it and the
  release-layout seam alone. `@kobato/server` and `@kobato/db` import neither the sdk nor the editor.
- Web direction: the design system is the kobato app's own, sayaka's public UI is its own fork, and the only front-end
  code they share is the sdk's. Root route data reaches shared modules only as document facts through the document shell
  — never `useRouteLoaderData`. The workspace's client tree (everything under `apps/kobato/src` but `server.ts` and
  `server/*`) never imports `@kobato/server`, `@kobato/db`, `@/server`, or sayaka; nothing imports the kobato app;
  sayaka touches no database and reaches kobato only over oRPC and the sdk's forwarding.
- Refactor from architectural correctness, not minimal diff size.

## Skills

`.agents/skills/` overrides these conventions on conflict. Repo-owned skills (`release`) live there directly; synced
skills are pinned in `skills-lock.json`.

## Build & CI

`pnpm run dev`, `pnpm run fmt`, `pnpm run lint`, `pnpm run test`, `pnpm run build`. Before committing: `fmt`, then
`lint`, then `test`, then `build`.

- `pnpm run build` builds the workspace, then the backend bundle, then sayaka. The live-instance suites:
  `pnpm run split:smoke` (the built kobato + sayaka pair — install gate, CSP/ETag/304, forwarded RPCs, rate-limit
  keying), `pnpm run sdk:smoke` (kobato behind the reference front — the sdk's perimeter without sayaka), and the
  release suites `dist:smoke`, `dist:e2e`, `dist:browser` over the unpacked tarballs (`tools/pack/AGENTS.md`).
- `pnpm run dev` is a Vite SSR host whose `honoDevHost` plugin loads `src/server.ts` through `@hono/vite-dev-server` and
  publishes the dev server on a `globalThis` slot that `startKobato` adopts instead of binding a port; a server-side
  edit re-evaluates on the next request behind the dev-host run-once guards (`@kobato/server/infra/dev-host-state` — the
  dev host has no `import.meta.hot`).
- `pnpm run bench:fonts` is local-only and regenerates `packages/fonts/BENCHMARK.md`; commit the regenerated files with
  the change that moves those numbers.
- `pnpm run lint` is the one static gate: `react-router typegen` for the three React Router apps, then
  `oxlint -c oxlint.config.ts` once over the workspace — lint rules and TypeScript diagnostics in a single pass. `tsc`
  is never run; each file type-checks through its nearest `tsconfig.json`, so a new package needs no root-level
  registration.
- Tailwind classes lint in the same pass (`oxlint-tailwindcss` recommended rules as-is;
  `settings.tailwindcss.entryPoint` maps each surface to its compile entry, the same ownership contract as
  `apps/kobato/src/styles/AGENTS.md`). Non-utility theme-hook classes are anchored as declaration-free selectors in the
  owning surface's partial so `no-unknown-classes` stays clean without suppressions.
- `@shadcn/lint` runs its six rules as bare `'error'` — no `overrides`, no `settings.shadcn`, no disable directives, the
  same rules in every test tree. A design-system component is recognized through the `components.json` nearest to the
  file; a caller never passes `className` to one — appearance and spacing go through its role-named props (`size`,
  `variant`, `block`, `radius`, …) and layout goes on a plain wrapper.

## Tests

Tests live next to the covered package — no root-level test tree — one purpose per file: unit →
`tests/unit/<mirrored-path>.test.ts`, integration (DB / real RPC) → `tests/it/`, snapshots → `tests/snaps/`. Files that
spin up the real DuckDB engine are `tests/it/*.duckdb.test.ts` (`pnpm test:duckdb`).

- Project registration: the root `vitest.config.ts` spreads `allTestProjects` from `@kobato/test/projects/registry` —
  the explicit, ordered table. No glob discovery; every file is matched exactly once and `e2e`/`browser` are registered
  nowhere (`apps/kobato/tests/arch/vitest-project-registry.test.ts`).
- Import `describe`, `it`, `expect`, `vi` from `vitest`; run through the root `test*` scripts with path filters; never
  select projects on the command line. The one rule set covers tests too: no `any`, no `as` (an intentionally partial
  mock goes through `unsafeCast<T>()` from `@kobato/api/floor/utils/unsafe-cast`), and a test never logs.
- Pool and isolation: every project spreads `vitestTestBase` (`maxWorkers: 4`, `isolate: false` — a worker is reused
  across files); trees whose files register module mocks or hold module-scoped product state run on `vmThreads`, and a
  file that cannot share its pool is `*.iso.test.ts` in its tree's isolated twin. Hygiene: no `process.chdir()` (spy on
  `process.cwd`), no runtime `process.env.TZ` writes outside the forks project, "no browser globals" tests declare
  `@vitest-environment node`, realm-safe DOM comparisons use identity. `tools/test/AGENTS.md` holds the project table.
- Coverage measures the backend/app runtime surface — `apps/*/src` minus their UI trees, `api`, `sdk`, `db`, `server`.
  The product UI trees and `@kobato/document` sit outside the thresholds by design.
- The live-instance suites boot real processes through the instance driver in `tools/pack/src/instance/`
  (`tools/pack/src/instance/AGENTS.md`).

## Git

Semantic commits in English (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`), imperative, lowercase subject,
no trailing period. Do not create commits unless explicitly asked.

## Release

`/release <version> <next-version>` — the skill automates the lifecycle. No PRs: direct fast-forward merge develop →
main. Version is baked at build time via `vite.config.ts` `define.__APP_VERSION__`.

## Defensive constraints

- Banned layer-root directories in any package: `actions/`, `middleware/`, `layouts/`, `services/`, `hooks/`, `db/`,
  `content/`, `assets/scripts/`. Sole exception: Inkling's `src/hooks/` and `src/services/`.
- Preserve public URLs, feed URLs, image endpoints, WordPress compatibility routes, and pagination routes.
- Never wrap SSR-critical DOM in a lazy `<Suspense>` whose fallback differs from the resolved content (React #418
  hydration mismatch): use a hydration-safe `useSyncExternalStore` gate or an eager import. Hydration mount points in
  projected `body_html` are parity-pinned (`musicPlayerFallbackHtml` ⇔ `MusicPlayerCard` paused).
- JS-driven animation goes only through the motion seam — `@/ui/design/lib/motion-elements` (the `EagerMotion*` elements
  and `EagerAnimatePresence`, with constants from `@/ui/design/lib/motion`), sayaka's own fork under `@/ui/design/` —
  under the root `MotionConfig` (`motion/react`, mounted by each front-end's `DocumentProviders` and error boundary); no
  other module imports `motion/react`. Simple hover/state styling stays on CSS `transition-*`.
- Never use React `<ViewTransition>` / `addTransitionType` / `document.startViewTransition` for element or navigation
  animation — named captures paint in the `::view-transition` overlay above every z-index. The theme-switch wipe in each
  front-end's own `ThemeProvider` is the sole consumer.
- `isolate: false` in `vitestTestBase` is a hard constraint: never flip the default back to `isolate: true`, and never
  add `isolate: true` to a project outside `ISOLATED_PROJECTS` in
  `apps/kobato/tests/arch/vitest-project-registry.test.ts`. A file that cannot share a worker is renamed
  `*.iso.test.ts`; a tree that cannot share a module registry moves to `vmThreads`.

## Dependencies

- Every version lives in the root `pnpm-workspace.yaml` `catalog:` table (`taze` edits it in place); every entry carries
  `^`, exact versions are locked in `pnpm-lock.yaml`. Each package declares every external package it imports — an
  undeclared import fails typecheck. Workspace links are `"workspace:*"`.
- Only native-dynamic-library packages required at production runtime belong in the ROOT `package.json` `dependencies`
  (`@napi-rs/canvas`, `sharp`, `@duckdb/node-api`, `@kobato/fonts`). Everything else is a devDependencies entry of the
  importing package — the release bundles from the full dev install and stages only the dynamic libraries under
  `natives/` — save for the two public packages, whose manifests say what a consumer must install; `private` stays
  `true` and their export targets stay `.ts` until the publishing format is decided.
- One exception: a root-run `vite-node` ENTRY file's direct bare imports resolve against the repository root's
  `node_modules`, so every EXTERNAL package an entry imports directly is a root devDependency.
- Engine-upgrade protocol (drizzle-orm/kit pairing, `.mapWith(Number)` on raw integer `sql` fields, the DuckDB 2.0 peer
  exception) lives in `packages/db/AGENTS.md`.
