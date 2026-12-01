# Project conventions

## Workspace

pnpm monorepo with three top-level code roots (`docs/` holds prose, gitignored `data/` holds runtime state):

- `apps/` — deployable apps: `kobato` (the backend and the workspace in one app, ADR-0012 §2: the `@kobato/server` Hono
  app that `src/server.ts` boots through `startKobato` and default-exports, and the workspace it serves — the admin,
  editor, and auth SPA as a React Router 8 **SPA** project (`ssr: false`, React 19, `appDirectory: 'src'`; the routes,
  the root, the UI tree, the document runtime, the styles) — under the base `/admin/`, so all workspace assets live at
  `/admin/assets/*`; two Vite projects with two outputs, the workspace build `build/workspace/client` through
  `vite.config.ts` and the backend bundle `build/server/index.js` through `vite.backend.config.ts`, neither writing into
  the other's directory), `sayaka` (the public-front-end split from ADR-0009: a React Router 8 SSR app that serves the
  public document perimeter and forwards `/rpc/*` and `/admin/*`+`/editor/*` to `kobato`), and `inkling-demo`
  (standalone Inkling playground, a React Router 8 **SPA** project like the workspace — `pnpm demo`, port 4323).
- `packages/` — the product packages (`packages/AGENTS.md` is the umbrella). The two PUBLIC packages — the ones an
  external user imports and that will be published (ADR-0012 §1): `packages/api` (`@kobato/api`, the contract the server
  implements — the oRPC procedure metadata, the client transport, the browser assembly, and the contract floor
  (`src/floor/`, the contract-vocabulary half of the old floor package)) and `packages/sdk` (`@kobato/sdk`, the sdk for
  an application standing in front of a kobato backend — the Hono layer with the forwarding, the two inbound protocol
  relays, the visitor address, and the scheme fix, configured through options, never an environment variable (ADR-0012
  §5): it depends on `@kobato/api` and nothing else of kobato; the server implements the contract and never depends on
  the sdk). The rest are private product packages, never published: `packages/base` (`@kobato/base`), the dependency
  floor (ADR-0012 §1) — eight isomorphic React-free directories — `utils`, `auth`, `distribution`, `sanitize`,
  `lexical`, `i18n`, `settings`, `catalog` — that every module of every project may import, with `@kobato/api` as its
  one kobato dependency and the direction between them pinned at directory level (`packages/base/AGENTS.md`) — plus
  `@kobato/server`, `@kobato/db`, `@kobato/ui`, and `@kobato/inkling`. `@kobato/server` owns the backend's boot sequence
  (`bootstrap/start-kobato`) and the workspace-serving Hono app (`http/kobato-app`, `http/spa-shell`) — the app hands
  over the workspace build's location, nothing more. `@kobato/fonts` (`packages/fonts`) is the Rust font-slicing addon:
  the product reaches it only through `nativeRequire` with a specifier string, never an import. `@kobato/ui`
  (`packages/ui`) is kobato's own front-end package: the design system, the document shell, the wire features the
  workspace renders that call a procedure — the notifications family, `use-logout`, `toast-api-error` — the comment
  surface (the Markdown comment editor and the content renderer, ADR-0012 §1), and the workspace's cross-domain reuse
  modules (the `list` / `filter-bar` / `image-edit` / `form` families with their hooks, `ConfirmDialog`, the `sortable`
  dnd adapter). `@kobato/inkling` (`packages/inkling`) is the Lexical editor with a React-free `/headless/` document
  model. Both are kobato's own UI and editor code, never a compatibility surface for external front-ends.
- `tools/` — dev-support packages (`test`, `pack`), none of which ships. Product `src/` never imports a tools package.
  `tools/test` holds everything an in-process test needs (fixtures and doubles, the Vitest project table, `repo-root`)
  and depends on no product package; `tools/pack` holds the SEA pipeline, the Vite plugins with the front-end config
  factory, and the release scripts, plus two internal layers — `src/instance/` (everything that runs out of process: the
  live-instance driver, the process primitives, the Playwright journey support with the package-root
  `playwright.config.ts`) and `src/trace/` (the OpenObserve DEV container tooling) — and depends on `tools/test`.
  Between the tooling packages the direction is `pack` → `test`, never the reverse, and the workspace dependency graph
  has no cycle of any kind (`apps/kobato/tests/arch/package-dag.test.ts`).

Package shape: `package.json`, `AGENTS.md` (required), `src/` (runtime source only), `tests/` mirroring `src/`, plus
`drizzle/` (db) or `assets|styles/` when owned; config files (`vite.config.ts`, `vitest.config.ts`, `tsconfig.json`,
`drizzle.config.ts`) live at the package root. `tools/` packages carry `package.json`, `AGENTS.md`, `src/`, with
`tests/` optional.

Naming (pinned by `apps/kobato/tests/arch/structure-conventions.test.ts`): `kebab-case.ts` modules, `PascalCase.tsx`
components, `use-kebab-case.ts(x)` hooks, `kebab-case-context.tsx` contexts, `*.controller.ts` controllers. Entity
directories and wire modules plural (`posts`, `comments`); mass nouns singular (`content`, `music`, `settings`,
`cache`). No `index.ts` barrels and no `export { X } from 'y'` re-exports — the exception is
`tools/pack/src/instance/browser/fixtures.ts`'s re-export of Playwright's `expect` beside its `test.extend` fixtures. A
new directory needs three or more sibling modules or a documented layer.

Runtime facts:

- `pnpm dev` / `pnpm start` run with cwd at the repository root (cwd-anchored `kobato.config.json` / `./data`);
  build-time code anchors paths on `import.meta.url` or the repository root, never `process.cwd()`; the backend finds
  the workspace's client build beside its own bundle (`clientAssetsRoot()` resolves `build/workspace/client` relative to
  its `import.meta.dirname`), never through the working directory.
- Three dev commands, plus the playground: `pnpm dev` (the backend on `127.0.0.1:4320` —
  `vite apps/kobato --config apps/kobato/vite.backend.config.ts`), `pnpm dev:admin` (the workspace on `127.0.0.1:4321` —
  `react-router dev apps/kobato` — proxying `/rpc`, `/health`, and `/ready` to the backend — `KOBATO_DEV_BACKEND_URL`,
  default `http://127.0.0.1:4320`), and `pnpm dev:public` (sayaka on port 4322 — its Vite config sets only the port, so
  it listens on Vite's default `localhost`, loopback only — forwarding to the workspace origin so `/admin/*` and
  `/rpc/*` both work through it; `SAYAKA_KOBATO_RPC_URL` points it at the backend directly when the workspace is not
  needed). `pnpm demo` (`pnpm -C apps/inkling-demo dev`) is the Inkling playground on port 4323 — it needs no backend.
- Distribution is a pair of SEA executables built by `pnpm run sea:build` (`tools/pack`): `dist-sea/kobato` (the
  backend + the workspace SPA) and `dist-sea/sayaka` (the public site), each with a `.sha256` sidecar; runtime config is
  `kobato.config.json`, validated through `CONFIG_TABLE`. `apps/kobato/package.json` is the version source of truth —
  every package carries the same version (`pnpm version:sync <version>` repairs drift).
- Tailwind: package-owned `@source` partials, exactly one compile per surface — the ownership contract lives in
  `apps/kobato/src/styles/AGENTS.md`.

## Documentation

- The root `README.md` is the repository's only README (vendored `.agents/skills/` payloads excepted); every other
  directory documents itself in `AGENTS.md`.
- Substantive conventions live in the package-root `AGENTS.md`; nested `src/**/AGENTS.md` is reserved for large internal
  layers. Docs load additively.
- Keep every AGENTS.md lean: contract, invariants, enforcing commands.

## Comments

Source carries no comments except:

- **Tool directives** — `@ts-expect-error` (always with a description; `ban-ts-comment` requires one),
  `/// <reference>`, `oxlint-*` / `eslint-*` suppressions, `oxfmt-ignore`, `@vitest-environment`, `c8 ignore`, and
  `@deprecated` tags.
- **License and attribution notices** for third-party code.

A comment must describe the present, never a past state of the tree (`apps/kobato/tests/arch/comment-hygiene.test.ts`).

## Import conventions

All imports are absolute and module specifiers omit `.ts`/`.tsx`. A workspace package resolves through its own
`package.json` `exports` — the one mechanism for the type checker, Vite, Vitest, and vite-node; the root
`tsconfig.base.json` carries compiler options only, no `paths`. Each app's `tsconfig.json` owns its aliases — source as
`@/...`, test helpers as `@tests/...` (`apps/kobato`, `apps/sayaka`; the demo declares `@/...` only) — so `@/...` always
means the importing app. Everything else is `@kobato/<package>/...`: a package imports itself through its own specifier
and its helpers as `@kobato/<name>/tests/<path>`. A wildcard export over a code tree is the conditional
`{ types: ["./*.ts", "./*.tsx"], default: "./*" }` — the `types` targets carry the extension because the type checker
probes nothing, `default` lets the bundlers probe — and a directory entry that lands on an `index.ts` names it
(`.../index`) for the same reason. The exceptions keep explicit `.ts` targets instead: `@kobato/base`, `@kobato/api`,
and the two tools packages, because Vite's config loader hands their graphs to plain Node. No relative specifiers in
source or tests — exceptions: React Router generated `./+types/*`; the SEA pipeline's two build-output entries
(`tools/pack/src/sea/server-entry.ts` → kobato's `build/server/index.js`, `sayaka-entry.ts` → sayaka's) and
`sayaka-entry.ts`'s tools-internal `./sayaka-sea-cli`, so the pipeline holds no dependency on the sayaka app; generated
probe JavaScript; and import-scanner test fixtures.

- Source never imports a package's `tests/` tree; the one sanctioned cross-package seam is
  `@kobato/<owner>/tests/utils/<name>` — the canonical fixture registry lives in `tools/test/AGENTS.md`.
- Inkling exposes every source module as `@kobato/inkling/<path>` and imports itself that way; outside
  `packages/inkling` the kobato app and the demo compose the editor through those source specifiers (plus
  `@kobato/inkling/register-card-decorate-adapter` for its side effect), while sayaka reaches only `/cards/*` and
  `/context/InklingHostContext` (plus the `cards.css` stylesheet) and `packages/server`/`packages/db` only `/headless*`
  — any other deep import past the entry surfaces fails the arch test.

## Layering

Dependency declarations are the enforcement; the graphs are pinned by the arch tests in `apps/kobato/tests/arch/`. This
section pins the direction graph only — package composition rules live in each package's own `AGENTS.md`.

- `@kobato/base` (`packages/base/`) is the dependency floor: eight directories whose direction is pinned at directory
  level (the directory DAG lives in `packages/base/AGENTS.md`); its one kobato dependency is `@kobato/api` (the
  contract's `src/floor/` vocabulary).
- Two rules carry the roots (ADR-0012 §1, pinned by `apps/kobato/tests/arch/package-dag.test.ts`): **`packages/base` may
  be imported by every module; `packages/server`, `packages/db`, and `packages/fonts` are mounted only by `apps/kobato`,
  its tests, and the tools**; **the public packages are `@kobato/api` and `@kobato/sdk`: `packages/api` imports no
  workspace package — its `src/floor/` is self-contained — and never an app, and `@kobato/sdk` imports `@kobato/api`
  only — never `packages/server`, `packages/db`, or `packages/fonts` — and never an app**.
- `packages/ui` and `packages/inkling` are kobato's own front-end packages, never a compatibility surface: `@kobato/ui`
  → `@kobato/api`, `@kobato/base`, `@kobato/inkling` (the one `InklingHostBridge` context import); `@kobato/inkling` →
  `@kobato/api`, `@kobato/base`. `@kobato/ui` is imported by `apps/kobato` and `apps/inkling-demo`; `@kobato/inkling` is
  imported by `apps/kobato` and `apps/inkling-demo`, by `apps/sayaka` through its `/cards/*` surface and the host
  context (`/context/InklingHostContext`, provided by sayaka's own bridge) only (plus the `cards.css` stylesheet), and
  its `/headless` surface only by `packages/server` and `packages/db`. `@kobato/sdk` sits beside the contract on the
  same step (`api` ← `sdk`, beside `api` ← `base`): it imports the api client and the contract's floor vocabulary,
  nothing else of kobato, and nothing else under `packages/` imports it; `@kobato/server` implements the contract and
  never depends on the sdk.
- `@kobato/api` → no workspace package: the contract validates post/page bodies with its own `floor/lexical` schemas
  (ADR-0012 §1), and `@kobato/base` depends on `@kobato/api` alone — its helpers consume `@kobato/api/floor/...`.
- `@kobato/api/browser/*` is the built-in frontend's ambient, UI-bound assembly — the browser client, the TanStack Query
  binding, and the contract's data hooks (`use-notifications`); a browser hook imports the contract, the client, and
  TanStack Query — never a UI package, never message copy, never a consumer's route data (ADR-0011 §3,
  `apps/kobato/tests/arch/base-react-free.test.ts`). `@kobato/server`, `@kobato/db`, and
  `packages/api/src/{contracts,rpc,client}` never import it.
- `@kobato/server` → `db`, `api`, `@kobato/base`, and Inkling only via `/headless`; never `ui` or `@kobato/sdk` in
  `src/`. `bootstrap/start-kobato` is its composition root — the one module that knows every layer, which nothing inside
  the package imports — and `apps/kobato/src` reaches the package through it and the SEA VFS seam alone.
- `@kobato/db` → `@kobato/api`, `@kobato/base`, inkling headless; it owns every query, transaction, native connection,
  and row model, never wire shapes.
- Web direction: `@kobato/ui` (`packages/ui`) is the design system, the document shell, the comment surface, the
  workspace's cross-domain reuse modules, and the wire features the workspace renders that call a procedure (ADR-0012
  §3); the workspace is the kobato app itself (`apps/kobato`: the admin, editor, and auth SPA, ADR-0012 §2), and sayaka
  owns its public UI in `apps/sayaka/src/ui` — its own fork of the ui modules it renders, free to diverge (ADR-0009,
  ADR-0011 §1): sayaka imports no `@kobato/ui`, and the only UI kobato's two front-ends keep sharing is inkling's cards.
  `@kobato/ui` imports `@kobato/api` and React Router where a feature needs them; root route data reaches shared modules
  only as document facts through the document shell (`packages/ui/src/components/document-shell`, ADR-0011 §1). The
  workspace's client tree — everything under `apps/kobato/src` but `server.ts` and `server/*` — imports the contract,
  kobato's own front-end packages, and the floor package and never `@kobato/server`, `@kobato/db`, `@/server`, or sayaka
  (`apps/kobato/tests/arch/web-direction.test.ts`); nothing imports the kobato app — not the public packages, never
  sayaka, where any path under `apps/kobato` is banned and `@/...` is sayaka's own source. The public site is
  `apps/sayaka` — an app, not part of the floor. No web source imports `@kobato/server` in production source (kobato
  allows it in its backend entry and tests-only; the workspace's test tree reaches both backend packages in the files
  `apps/kobato/AGENTS.md` names, declared as test dependencies only). The browser oRPC client is typed exclusively
  through `@kobato/api`.
- `apps/kobato/src` holds the backend entry and the workspace side by side: `server.ts` calls `startKobato` and
  default-exports the app, `server/*` holds the two app-side seams (the workspace build's location, the Vite dev server
  reference), and everything else — `root.tsx`, `routes.ts`, `routes/`, `ui/`, `lib/`, `document/`, `seo/`, `styles/` —
  is the workspace SPA.
- `apps/sayaka` is the public-front-end split (ADR-0009): it never imports anything from the kobato app —
  `@kobato/server`, `@kobato/db`, `@kobato/ui`, the `@/...` alias, or any path under `apps/kobato` — and never touches
  the database; it reaches `kobato` exclusively over oRPC (`createKobatoServerClient` from `@kobato/api`) and HTTP
  forwarding. Its declared-dependency allow-list and src targets are pinned in
  `apps/kobato/tests/arch/package-dag.test.ts`.
- Refactor from architectural correctness, not minimal diff size.

## Skills

`.agents/skills/` overrides these conventions on conflict. Repo-owned skills (`release`) live there directly; synced
skills are pinned in `skills-lock.json`.

## Build & CI

`pnpm run dev`, `pnpm run fmt`, `pnpm run lint`, `pnpm run test`, `pnpm run build`. Before committing:
`pnpm run fmt && pnpm run lint`, then `pnpm run test`, then `pnpm run build`. `pnpm run build` runs
`pnpm -C apps/kobato build` — the workspace (`react-router build` → `apps/kobato/build/workspace/client`, plus the
prerender-only `build/workspace/server`) and then the backend bundle (`vite build --config vite.backend.config.ts` →
`apps/kobato/build/server/index.js`) — and then sayaka; `pnpm run dev:public` runs the sayaka dev server, and
`pnpm run split:smoke` boots the built kobato + sayaka pair and verifies the split deployment perimeter (install gate,
CSP/ETag/304, forwarded RPCs, rate-limit keying).

Dev workflow: three commands, three processes. `pnpm run dev` is the backend — a Vite SSR host
(`apps/kobato/vite.backend.config.ts`) on 4320 whose `honoDevHost` plugin (`@kobato/pack/vite/hono-dev-host`) loads
`apps/kobato/src/server.ts` through `@hono/vite-dev-server`, publishes the Vite dev server on the `globalThis` slot so
`startKobato` adopts its `httpServer` instead of binding a port, and serves `/rpc/*`, `/health`, and `/ready` through
the Hono app — a server-side edit re-evaluates the changed module chain on the next request behind the dev-host run-once
guards (`@kobato/server/infra/dev-host-state`; the dev host has no `import.meta.hot`). `pnpm run dev:admin` is the
workspace on 4321 (`pnpm -C apps/kobato dev:admin` → `react-router dev apps/kobato`): React Router's dev middleware
serves the `/admin/*` + `/editor/*` documents (and `.data` requests) while `/rpc`, `/health`, and `/ready` proxy to the
backend (`KOBATO_DEV_BACKEND_URL`, default `http://127.0.0.1:4320`). `pnpm run dev:public` adds the public origin on
4322; sayaka forwards `/rpc/*` and `/admin/*`+`/editor/*` to a single target — in dev the workspace origin, which serves
both through its proxy (`SAYAKA_KOBATO_RPC_URL`, default `http://127.0.0.1:4321/rpc`).

`pnpm run bench:fonts` is local-only (`packages/fonts/scripts/bench/`): it regenerates `packages/fonts/BENCHMARK.md`,
its charts and `benchmark/results.json` from the production fonts. Rerun it when a fonts change is meant to move those
numbers and commit the regenerated files with it.

`pnpm run lint` is the one static gate: it runs `react-router typegen` for the three React Router apps
(`pnpm -C apps/kobato typegen`, `pnpm -C apps/sayaka typegen`, `pnpm -C apps/inkling-demo typegen` — each script `cd`s
to the repository root and names its project directory, so the generated types land under that app from any working
directory; route modules import generated `./+types/*`; the pre-commit hook runs the same typegen), then
`oxlint -c oxlint.config.ts` once over the whole workspace — lint rules and TypeScript compiler diagnostics in a single
pass. There is no separate type-check command and `tsc` is never run (`oxlint.config.ts` sets `typeAware`/`typeCheck`).
Each file type-checks through its nearest `tsconfig.json`, so a new package or config file needs no root-level
registration. The root `tsconfig.json` covers only the root `*.config.ts` files. oxlint skips `.gitignore`d and
`ignorePatterns` paths: a gitignored tsconfig input (the generated `apps/kobato/.react-router/types/`,
`apps/sayaka/.react-router/types/`, and `apps/inkling-demo/.react-router/types/`) is never type-checked. Tailwind
classes lint in the same pass through `oxlint-tailwindcss` with its recommended ruleset as-is
(`extends: [tailwindcss()]` in `oxlint.config.ts` — no `tailwindcss/*` rule overrides, no disable directives):
`settings.tailwindcss.entryPoint` maps each surface's sources to its own compile entry — the same ownership contract as
`apps/kobato/src/styles/AGENTS.md`, with inkling's rendered/host cards (`src/{cards,headless/cards,host-cards}`) linted
against sayaka's public entry because `cards.css` bridges their product tokens and the `not-typeset` opt-out lives in
the typeset sheet. The plugin's `enforce-sort-order` owns class order — oxfmt carries no `sortTailwindcss` config.
Non-utility theme-hook classes (`typeset`, `comment-content`, `text-link`, `font-theme`, …) are anchored as
declaration-free selectors in the owning surface's partial so `no-unknown-classes` stays clean without suppressions.
`ignorePatterns` holds no source: its two entries cover vendored skills and generated migrations, nothing with a
`.ts`/`.tsx`. Every fixture suite (the `cva`/`cn` suites included) composes classes the owning compile knows. The email
templates are no Tailwind surface: their styling lives in the email stylesheet carrier and is inline-referenced through
rule markers and dark-mode data attributes, so email markup carries no class a Tailwind build would have to know
(`packages/server/src/infra/AGENTS.md`).

`@shadcn/lint` runs through `jsPlugins` with its six rules — `no-restyle`, `no-raw-colors`, `no-arbitrary-values`,
`no-inline-styles`, `no-unknown-classes`, `require-static-classes` — as bare `'error'`, under the workspace's one rule
set: no `overrides` block, no `settings.shadcn` (`allow`, `contracts`, `ignoreImports`), no disable directives, and the
same rules in every test tree. A design-system component is recognized through the `components.json` nearest to the file
— the root one for `@kobato/ui` (`ui` → `@kobato/ui/components`, which is why the root `package.json` carries
`@kobato/ui` as a devDependency), and one per other surface (`apps/kobato`, `apps/sayaka`, `packages/inkling` plus the
one beside each card zone, `apps/inkling-demo/src/inkling`), each naming that surface's Tailwind entry so class and
token lookups resolve against the sheet that actually compiles the file. A caller never passes `className` to a
design-system primitive: appearance and spacing go through its role-named props (`size`, `variant`, `block`, `radius`,
…) — add a prop to the primitive when the design calls for one — and layout (`flex-1`, `w-full`, margins) goes on a
plain wrapper.

## Tests

Tests live next to the covered package — no root-level test tree.

- Single-purpose rule: unit (pure logic, mocks) → `tests/unit/<mirrored-path>.test.ts`; integration (DB / real RPC) →
  `tests/it/`; snapshots → `tests/snaps/`. One file never mixes purposes. Tests that spin up the real DuckDB engine live
  in `tests/it/` named `*.duckdb.test.ts`; the suffix routes them into the owning package's `-duckdb` project
  (`pnpm test:duckdb`; they also run under `pnpm test`). `@kobato/base` mirrors each of its eight directories under its
  name — `tests/<directory>/unit/<mirrored-path>.test.ts` (catalog also `tests/catalog/snaps/`).
- Project registration: the root `vitest.config.ts` spreads `allTestProjects` from `@kobato/test/projects/registry` —
  the explicit, ordered project table. No config glob discovery; every test file is matched exactly once and
  `e2e`/`browser` are registered nowhere (`apps/kobato/tests/arch/vitest-project-registry.test.ts`).
- The live-instance suites (`split:smoke`, `sea:smoke`, `sea:e2e`, `sea:browser`, `trace:smoke`) boot the real
  kobato+sayaka pair or the dev servers through the instance driver in `tools/pack/src/instance/` and drive the browser
  through `tools/pack/src/instance/browser/` (`tools/pack/src/instance/AGENTS.md`); the e2e and browser trees import
  `@kobato/pack/instance/client/*` and `@kobato/pack/instance/browser/*`.
- Import `describe`, `it`, `expect`, `vi` from `vitest`; run through the root `test*` scripts; `pnpm test <path>` for
  path filters; never select Vitest projects on the command line.
- Pool/isolation: every project spreads `vitestTestBase` from `@kobato/test/vitest.base.ts` — `maxWorkers: 4`,
  `isolate: false`, so a worker thread is reused across files instead of restarted per file. Trees whose files register
  module mocks (`vi.mock`) or hold module-scoped product state run on `vmThreads` (a fresh VM context per file, worker
  reused); a file that needs an isolated real thread is named `*.iso.test.ts` and routed into its tree's `-iso-` twin.
  Pool defaults, the per-project table, and the `*.iso` contract live in `tools/test/AGENTS.md`.
- Hygiene: no `process.chdir()` (spy on `process.cwd`), no runtime `process.env.TZ` writes outside the forks project,
  "no browser globals" tests declare `@vitest-environment node`, realm-safe DOM comparisons use identity (`!==`).
- Tests import production code through the same package-root specifiers; test-local helpers may stay relative. The one
  rule set covers tests too: no `any`, no `as` — an intentionally partial mock goes through `unsafeCast<T>()` from
  `@kobato/api/floor/utils/unsafe-cast` — and a test never logs; a CLI or probe prints through `process.stdout.write`.
- Coverage measures the backend/app runtime surface — `apps/kobato/src` (minus the workspace UI tree: `ui/**`,
  `routes.ts`, `root.tsx`), `apps/sayaka/src` (minus its UI tree and framework entries: `ui/**`, `routes.ts`,
  `root.tsx`, `entry.server.tsx`), `api`, `sdk`, `db`, `server`, and `@kobato/base`. The product UI trees — everything
  under `packages/ui`, `apps/kobato/src/ui`, `apps/sayaka/src/ui`, and `@kobato/inkling` — sit outside the workspace
  coverage thresholds by design.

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
  hydration mismatch). The root `LazyMotionConfig` imports eagerly; other SSR-critical DOM uses a hydration-safe
  `useSyncExternalStore` gate or an eager import. Hydration mount points in projected `body_html` are parity-pinned
  (`musicPlayerFallbackHtml` ⇔ `MusicPlayerCard` paused).
- JS-driven animation goes only through the two motion seams — `@kobato/ui/components/lazy-motion` (the
  `LazyMotionConfig` provider) and `@kobato/ui/lib/motion-elements` (the eager `EagerMotion*` elements and
  `EagerAnimatePresence`), sayaka's own forks under `@/ui/design/` — never a direct runtime `motion/react` import
  anywhere else. Simple hover/state styling stays on CSS `transition-*`.
- Never use React `<ViewTransition>` / `addTransitionType` / `document.startViewTransition` for element or navigation
  animation — named captures paint in the `::view-transition` overlay above every z-index. The theme-switch wipe in each
  front-end's own `ThemeProvider` (`packages/ui/src/lib/ThemeProvider.tsx` and sayaka's fork) is the sole consumer.
- `isolate: false` in `vitestTestBase` is a hard constraint: never flip the default back to `isolate: true`, and never
  add `isolate: true` to a project outside `ISOLATED_PROJECTS` in
  `apps/kobato/tests/arch/vitest-project-registry.test.ts`. A file that cannot share a worker is renamed `*.iso.test.ts`
  into its tree's isolated twin; a tree that cannot share a module registry moves to `vmThreads`.

## Dependencies

- Every version lives in the root `pnpm-workspace.yaml` `catalog:` table; `taze` edits it in place. Every catalog entry
  carries `^`; exact resolved versions are locked in `pnpm-lock.yaml`.
- Each package declares every external package it imports — an undeclared import fails typecheck. Workspace links are
  `"workspace:*"`.
- Only native-dynamic-library packages required at production runtime belong in the ROOT `package.json` `dependencies`:
  `@napi-rs/canvas`, `sharp`, `@duckdb/node-api`, `@kobato/fonts` (workspace addon, `nativeRequire`-only). Everything
  else is a devDependencies entry of the importing package — the SEA binary builds from the full dev install. One
  exception: a root-run `vite-node` ENTRY file's direct bare imports resolve against the repository root's
  `node_modules`, so every EXTERNAL package an entry imports directly is a root devDependency (today `@playwright/test`
  and `bcryptjs` for the `tools/pack` scripts, beside `@kobato/pack` and `@kobato/test`, which the root declares for its
  own scripts); workspace packages resolve regardless of the root manifest, and dependencies of dependencies resolve
  through the importing package's `node_modules`.
- Engine-upgrade protocol (drizzle-orm/kit pairing, `.mapWith(Number)` on raw integer `sql` fields, the DuckDB 2.0 peer
  exception) lives in `packages/db/AGENTS.md`.
