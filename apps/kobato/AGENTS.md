# Kobato app — the workspace SPA and the backend

`apps/kobato` (package name `kobato`) is the kobato deployable: one app holding the backend — the `@kobato/server` API
app that `src/server.ts` boots through `startKobato`, carrying the `/rpc/*` oRPC transport — and the workspace it serves
under `/admin/*` and `/editor/*`: the admin, editor, and auth SPA as a React Router 8 project (`appDirectory: 'src'`,
`ssr: false`, `routeDiscovery: { mode: 'initial' }`) whose build is a static client tree under the `/admin/` base. The
two halves share one package because they only ever ship together: the backend finds the workspace build beside its own
bundle, never through a package name and never through the working directory. Every public resource and document is
sayaka's, served over oRPC and the two forwarded path families; `apps/kobato/package.json` is the version source of
truth for every package and for the `__APP_*__` build globals of both builds.

## The backend entry

- `src/server.ts` calls `startKobato` with the listener, the workspace `mount`, the workspace install-gate policy, and
  its cookie-exempt asset prefix; in production the package binds the listener, under Vite the entry hands over the dev
  server's `httpServer`. It default-exports the app and carries no `import.meta.hot.accept()` — the dev host loads this
  graph with `hmr: false`, so an HMR boundary here would be dead code (`tests/arch/server-public-surface.test.ts`).
- `src/cli.ts` is the `kobato` command: `--version`, `--help`, `doctor [--json]`, `rollback`, and the `--smoke-*` probes
  are handled through dynamic imports of `@kobato/server/infra/distribution/*` and exit before the server graph
  evaluates (the config module creates the config file and exits on an invalid one at import time); everything else
  `await import('@/server')`. It is the second entry of the backend bundle (`build/server/cli.js`).
- `src/server/` holds what only the app knows: `client-assets-root` (`clientAssetsRoot()` resolves `client/` of the
  release directory through `releaseResource()` when running from a release, and `build/workspace/client` relative to
  its own module on disk otherwise — right from `src/server/` in dev and from `build/server/index.js` in the bundle,
  whatever the working directory), `dev-server-ref` (the Vite dev server from the `globalThis` slot), and `workspace/` —
  the shell the entry mounts over the API app: the `/admin/assets/*` statics with a one-year cache, the `/admin/*` and
  `/editor/*` documents through the nonce-CSP shell, the final 404, plus the two workspace facts handed to
  `startKobato`. These and `src/server.ts` are the app's only server-side modules.
- `vite.config.ts` is one config with two branches on `isSsrBuild`: everything else — `react-router dev`,
  `react-router build`, `typegen` — is the workspace SPA; `vite build --ssr` is the backend bundle (`src/server.ts` in,
  `build/server/index.js` out, with the process worker written beside it), building the `ssr` environment alone so it
  never touches the workspace build.

## The workspace SPA

- `src/root.tsx`, `src/routes.ts` are the framework entry (SPA mode prerenders the fallback document, renamed to
  `index.html`); `src/zod-config.ts` must be imported first, before any schema evaluates — it imports nothing on
  purpose, so its Zod global config lands before Zod loads — and `src/zod-message-ids.ts` follows it, installing the
  process-wide Zod message-id error map for the browser (`tests/arch/zod-message-ids.test.ts`).
- `src/ui/` is the admin product layer — see `src/ui/AGENTS.md` and `src/ui/settings/AGENTS.md`. The oRPC client is
  typed through `@kobato/sdk/browser/client`; wire DTO shapes come from `@kobato/api/contracts`. Never import
  `@kobato/api/floor/catalog/seo` here (route title/meta resolution is app code) and never `@kobato/inkling` outside
  `ui/editor`. The intra-app feature graph is pinned by `ALLOWED_FEATURE_IMPORTS` in
  `tests/arch/admin-feature-graph.test.ts`: `ui/shared` keeps only the inkling-label glue (imported by `editor` alone);
  every other cross-feature edge is an audited allowlist row.
- The client tree is browser-safe: everything under `src/` but `src/server.ts` and `src/server/*` imports no
  `@kobato/server`, no `@kobato/db`, and no `@/server` module, value or type (`tests/arch/web-direction.test.ts`). The
  test tree is the one exception: `@kobato/server` and `@kobato/db` are test-only devDependencies for the files that
  drive the real harnesses, reset the analytics executor, or pin server helpers.
- Legacy-regression bans (the admin UI): no `blog.config.ts`, no `DEFAULT_SETTINGS` / `BlogConstants` / per-section
  "reset to defaults" actions / monolithic `BlogConfigContext` (settings UI uses per-section hooks), no
  `data-admin-shell` selector, no `ui/ui/shadcn/components/ui/` nesting.
- `src/lib/` holds the client code every loader and action shares: the one-per-document `public.content.bootstrap`
  singleton (`root-bootstrap`, requested with `scope: 'workspace'` so the admin SPA receives its full message catalog),
  the client action-result and auth-error helpers, `guardLoader('<role>')`, and `notFound()` (React Router 8 has no
  `notFound` export). `src/seo/` is the typed route-meta factory over the contract's SEO builders. `src/document/` holds
  the document-level behavior mounted once by the root.
- The workspace has no route warmup: no idle script, no manifest fetch, no `virtual:kobato-route-warmup` — that is the
  public site's.
- Imports: app source as `@/...`, app test helpers as `@tests/...`, product code through `@kobato/<package>/...` — never
  a relative specifier outside React Router's generated `./+types/*`; no barrels, no re-exports. `drizzle-orm` is a
  tests-only devDependency.

## Build & dev

- `pnpm -C apps/kobato build` builds the workspace first (`build/workspace/client` referenced as `/admin/assets/*`, plus
  the prerender-only server build), then the backend bundle into `build/server`; neither build writes into the other's
  directory. No product code resolves the client build through the working directory — `client-assets-root.ts` and the
  release staging are the only readers. The backend bundle has two entries (`index` from `src/server.ts`, `cli` from
  `src/cli.ts`); `pnpm start` runs `node ./apps/kobato/build/server/cli.js`, which finds the workspace build beside
  itself; `pnpm run dist:build` turns the same outputs into `dist/kobato-<target>.tar.gz`.
- `pnpm dev` is ONE server on `127.0.0.1:4321`: the API (`/rpc/*`, `/health`, `/ready`) and the workspace SPA on the
  same origin. `vite.config.ts`'s Vite dev server hosts both — `honoDevHost` (`tools/pack/AGENTS.md`) loads
  `src/server.ts` and serves every request through the Hono app except the SPA's own paths, `/` and `/admin/*`, which
  pass to Vite and React Router (the dev documents come from React Router's dev handler, not the production nonce-CSP
  shell). A dev-only pre-middleware rewrites `/editor/*` → `/admin/editor/*` so Vite's base middleware lets them
  through. The dev script takes the Vite CLI passthrough flags, which is how the instance driver boots it on a free
  port.
- `vite.config.ts`'s default branch is one call to `frontEndConfig` (`@kobato/pack/vite/front-end-config`): port 4321,
  kobato's `__APP_*__` identity, the `/admin/` base, the `/editor` rewrite, `honoDevHost` (`src/server.ts`, excluding
  `/` and `/admin/*`), and `svgr` around the shared plugin list, and the dependency pre-bundling. Vite `base: '/admin/'`
  prefixes every client asset URL while route URLs stay `/admin/...` and `/editor/...` — React Router's `basename` stays
  `/`, independent of Vite's `base`.
- `pnpm -C apps/kobato typegen` writes the route types; `pnpm run lint` and the pre-commit hook run it first. `tests/` —
  see `tests/AGENTS.md`.

## Document runtime

- Document-level hooks mount once per document — never per form or per route component that can render more than once.
- iOS auto-zoom: iOS Safari zooms when focusing a control with `font-size < 16px`, and rewriting the viewport `<meta>`
  from `focusin` is too late. The lock is refcounted in `@/ui/design/lib/viewport-zoom-lock` (iOS/iPadOS WebKit only):
  `useIosNoZoomOnFocus()` is mounted once at the top of the root `App` and is the only lock holder. Do NOT re-install it
  per form and do NOT rewrite the viewport `<meta>` anywhere else.
- Chunk-error recovery drives `triggerChunkReload` from `@/ui/design/lib/chunk-reload`, the reload store the document
  shell's `ChunkReloadOverlay` subscribes to.
- The root `Layout` renders the design system's `DocumentShell` over `DocumentFacts` mapped from the root loader data by
  `documentFactsFrom` (`src/document/document-facts.ts`), filling the `head` slot with `Meta` + `Links` and the
  `bodyEnd` slot with `ScrollRestoration` + `Scripts`; the root `App` mounts `DocumentProviders` (theme → settings →
  motion config → locale sync) inside `QueryClientProvider`. Workspace hooks read the shell's document facts, never the
  root loader. The shell is static: no nonce props (the shell handler injects the nonce into every inline script) and no
  loader-data-dependent preload links. The root `HydrateFallback` is the branded splash prerendered into the SPA
  fallback document.
