# Sayaka conventions

`apps/sayaka` (package name `sayaka`) is the server-rendered public frontend of Kobato: a React Router 8 framework-mode
SSR app (`appDirectory: 'src'`) that serves every public route of the site — home and paginated listings, archives,
categories, post and page details, the feed, sitemap, robots, manifest, legacy redirects, the storage and font resources
— and owns the public document perimeter. It talks to a `kobato` backend **over oRPC only** (`createKobatoServerClient`
from `@kobato/api/client`): no database, no settings store, no domain logic. It is on its way to its own repository and
reaches nothing of kobato besides `@kobato/sdk` and `@kobato/api`.

## Contract

- Perimeter order (`src/server/perimeter.ts`): error handler → scheme fix → request id → pino request log → compress →
  document response headers (after `next()`) → cookie relay (after `next()`) → trailing-slash → WordPress decoy →
  forwarded families → the two inbound-protocol handlers. Static assets (`/assets/*`) are served by the vendored Hono
  glue before this chain and fall through on a miss.
- One per-request context (`src/server/request-context.ts`):
  `{ cspNonce, client, responseHeaders, bundle, analyticsEventId, bootstrap }`, built by `buildLoadContext`, shared with
  the document-headers step and the cookie relay. `bootstrap()` is ONE memoized promise per document request: the root
  loader awaits it, applies the `noAdmin` 303 to NAVIGATIONS only (`isNavigationRequest` — no `Sec-Fetch-Dest`, or
  `document`; sub-resource destinations such as `image`/`style`/`empty` continue so the setup shell's branding answers
  pre-install), and stores `blogSettings` in the bundle; leaf loaders await the same promise — a 304's
  `Content-Language` comes from the bootstrap output's `i18n.locale`, never from the raw setting or a default. The
  cookie relay is the ONLY place kobato's `Set-Cookie` reaches the browser, and only on `text/html` documents: feeds,
  the sitemap, robots, and the manifest carry no cookie (forwarded `/rpc/*` responses are raw pass-through and keep
  kobato's own cookies). Leaf loaders fire their procedure call BEFORE awaiting `bootstrap()` and wrap that early
  promise in `sinkUnhandledRejection` (`src/server/unwrap.ts`): the root loader's 303 abandons in-flight sibling
  loaders, and an unguarded rejection would crash the process.
- Analytics event id: sayaka mints one UUID per document request, sends it on every oRPC call as
  `X-Kobato-Analytics-Event` (`ANALYTICS_EVENT_HEADER`), and returns it in loader data as `eid`, so kobato's server-side
  page view and the browser beacon share one join key.
- Forwarding is FINAL and lives in `@kobato/sdk`: `/rpc/*`, `/admin/*`, `/editor/*` proxy to kobato with streamed
  bodies, `redirect: 'manual'`, inbound spoofable proxy headers dropped and re-derived, hop-by-hop headers stripped both
  ways. The upstream fetch is bounded by the response-header timeout (`SAYAKA_KOBATO_TIMEOUT_MS`, default 30 s; raised
  to a forwarded procedure's declared `requestTimeoutMs` when larger; released once kobato's headers arrive) — a timeout
  answers `504` plain text where an unreachable upstream answers `502`. The upstream request asks for
  `accept-encoding: identity` and the upstream `content-encoding`/`content-length` are dropped: sayaka's own
  `compress()` is the only encoder on the path. No other request ever reaches kobato as a forwarded pass-through
  (`tests/arch/public-surface.test.ts`).
- Scheme fix and visitor address are the sdk's middlewares too, composed from `createKobatoHono<Env>(kobatoHonoOptions)`
  in `configurePerimeter`; the trust gate is loopback or `SAYAKA_TRUSTED_PROXIES` — untrusted peers are used verbatim
  and their proxy headers ignored.
- Configuration lives entirely in `src/server/config.ts` (`SAYAKA_HOST`, `SAYAKA_PORT`, `SAYAKA_KOBATO_RPC_URL`,
  `SAYAKA_KOBATO_TIMEOUT_MS`, `SAYAKA_TRUSTED_PROXIES`; zod-validated, fail fast in production). No other sayaka module
  reads `process.env` (the vendored `src/server/hono/` glue excepted). Logging is pino (`src/server/logger.ts`, silent
  under test) carrying method, path, and request id only — never headers.
- Process lifecycle (`src/server/lifecycle.ts`): `unhandledRejection` is logged and never crashes the process (React
  Router abandons in-flight loaders on the root 303, and streamed extras can outlive their render); `SIGTERM`/`SIGINT`
  close the HTTP server captured through `createHonoServer`'s `onServe`, force-exiting after 10 s.

## Invariants

- The public site's viewer interactions ride the promoted `publicContract` procedures only (`public.likes.*`,
  `public.friends.apply`, `public.notifications.*`, `public.newsletter.*`, and the signed-in own-comment writes). For
  signed-in workspace affordances rendered inside the public page — in-place comment moderation and the notifications
  drawer's compose/recall — sayaka reaches a FROZEN set of `admin` procedures (`admin.comments.{approve,edit,delete}`,
  `admin.notifications.{sendDirect,sendBroadcast,recall}`, `admin.users.list`): it carries no external guarantee and
  cannot grow without a deliberate edit to its pin (`tests/arch/frozen-admin-set.test.ts`).
- Imports its own source as `@/...` and its test helpers as `@tests/...`; never imports anything from the kobato app,
  `@kobato/server`, `@kobato/db`, `@kobato/inkling`, or `@kobato/document`; `src/` never imports `@kobato/pack` or
  `@kobato/warmup`. The detail bodies' `useMusicPlayers` hydration is `@kobato/sdk/cards/use-music-players`, mounted
  under sayaka's own `InklingHostBridge` in `src/ui/document/` over `@kobato/sdk/context/InklingHostContext`; the
  rendered-body stylesheet is `@kobato/sdk/styles/cards.css` in `src/styles/public.css`. Pinned by
  `tests/arch/import-boundary.test.ts`.
- Sayaka owns its entire UI layer in `src/ui/**` — the design-system fork (`src/ui/design`, free to diverge from the
  workspace's; `components.json` at the app root is `@shadcn/lint`'s view of it), the document runtime
  (`src/ui/document`), the notifications family, the comment editor (Markdown, `src/ui/comments`), and the product
  features. Nothing here is imported from the kobato app; shared iOS/viewport/chunk-recovery helpers are sayaka's own
  copies.
- The root `Layout` renders sayaka's own `DocumentShell` over `DocumentFacts` mapped from the root loader data
  (`documentFactsFrom` in `src/document/document-facts.ts`): the shell owns the document element, head, fonts,
  `I18nProvider`, and the chunk-reload overlay; the `head` slot carries `Meta`/`Links`, the webmention link, and the
  critical-chunk preloads, the `bodyEnd` slot `ScrollRestoration`, `Scripts`, and `RouteWarmupScript` with the CSP
  nonce. `App` mounts sayaka's own `DocumentProviders` (theme → settings → motion config → locale sync) inside
  `QueryClientProvider`. Public modules read document facts (`useDocumentClock`, `useLogout`'s CSRF token) from the
  shell — never through `useRouteLoaderData` (the public layout route's `currentUser` read is the one exception).
- The two inbound protocols are perimeter handlers in the sdk, not React Router routes, so raw-body POSTs keep their
  limits and status semantics without the document pipeline's root-loader bootstrap. Each builds its per-request server
  client over `createKobatoServerClient` and keys kobato's rate limits on the forwarded visitor address:
  `rumIntakeRelay` answers `POST /api/rum/intake/*` with `Cache-Control: no-store` on every answer, vetoes compressed
  batches (415), caps the read at 1 MiB (413), and re-emits the envelope (202 empty; `{error:{message}}` for the error
  statuses with its `Retry-After`); `webmentionReceive` answers `POST /webmention` with the 16 KiB form cap (413) and
  re-emits accepted → 202 `{"status":"pending"}`, invalid/disabled → 400/410, and decoded `ORPCError`s byte-identically.
- Every other former legacy family serves from sayaka itself: feeds, the sitemap, robots, the manifest, the `/tags` and
  `/search` 301s (pure local builders in `src/server/site-files.ts`), and — as procedure pairs — the branding assets, OG
  and calendar images, avatar images, embedded fonts, and storage objects. The former `/assets/*` miss-fallback to
  kobato is GONE: kobato's workspace assets live inside the forwarded `/admin/*` family.
- Resource routes are registered OUTSIDE the public layout in `src/routes.ts`, a loader that returns the `Response`, and
  share the one wire-to-route adaptation beside the document one — `unwrapResource` in `src/server/unwrap.ts` (procedure
  signal → 200 with body/content type/ETag/Cache-Control/Content-Language, `not-modified` → 304 with the same header
  profile, `redirect` → 302 + Location, `range-not-satisfiable` → 416, `ORPCError('NOT_FOUND')` → 404, `BAD_REQUEST` →
  empty 400, `TOO_MANY_REQUESTS`/`SERVICE_UNAVAILABLE` → 429/503) — never a per-route copy. The `profile` option carries
  the family header constants: `'binary'` sets `X-Content-Type-Options: nosniff`, `'media'` adds `Accept-Ranges: bytes`.
  A streaming answer never buffers: the media routes read the transport capture (`takeResourceStream(procedure)`) and
  build the browser `Response` from it directly, aborted with the inbound signal. Every leaf procedure promise still
  goes through `sinkUnhandledRejection`. The `ok` ETag is the strong procedure tag; sayaka's `compress()` weakens it on
  gzipped 200s exactly as kobato's perimeter did. A known change of the split: every resource request also runs the root
  loader's bootstrap, so a non-browser client hitting an uninstalled instance 303s even `/robots.txt` — accepted;
  browser sub-resources are the narrow exception, and `branding.asset` is `installGateExempt` so the setup shell's
  branding answers 200 pre-install while the gated font/storage families answer an error status, not a redirect.
- `src/server/hono/` is the vendored `react-router-hono-server` glue (MIT, see its `LICENSE`): it imports sayaka's own
  config/logger, never `@kobato/server`. Its listener binds `HTTP_SERVER_OPTIONS`
  (`@kobato/api/floor/utils/http-server-options` — the one source of Node `http.ServerOptions` both Kobato listeners
  bind). `clientAssetsRoot()` in `node.ts` is the one SEA seam (under the sayaka binary `<vfs-root>/sayaka-client`, on
  disk `../client` beside the built server); the SEA awareness sayaka needs lives in `src/server/sea.ts`. The
  injected-entry side (`tools/pack/src/sea/sayaka-entry.ts` and its CLI) belongs to the SEA pipeline, never to `src/`;
  the build-time dev plugin is `@kobato/pack/vite/react-router-hono-server`, which hands the Vite dev server to the app
  through a `globalThis` slot (`dev-server-ref.ts`, dev only).
- Route warmup is split build tooling from run time. The tool is `@kobato/warmup/plugin` (`tools/warmup/AGENTS.md`) — a
  self-contained, product-free Vite plugin fed sayaka's tiers and excluded chunk patterns from `vite.config.ts` as data
  options: it parses the React Router client manifest itself, compiles its own idle script into
  `virtual:kobato-route-warmup` (the compiled script and the sentinel, typed by
  `src/route-warmup/compiled-script.d.ts`), and writes `warmup-manifest.json` v2 — entry chunks, the flat route tree
  with pre-filtered chunks, tier1, tier2 — into the client assets. The run time is sayaka's: the manifest guard
  (`src/route-warmup/warmup-manifest.ts`), the server reader over the SEA VFS (`src/server/warmup-manifest.ts` —
  `getWarmupManifest`, `getCriticalChunksForPathname` matching the artifact's route tree), the sentinel injection
  (`inject.ts`), and `RouteWarmupScript` with the CSP nonce. The artifact file is the whole contract between the two;
  `tests/it/vite/route-warmup.test.ts` runs the real plugin over a real client manifest and through the server reader. A
  `vite.config.ts` import chain may carry no runtime `@/` import: Vite bundles the config without tsconfig paths, so the
  chain stays loadable by Node's native loader, Vite's planned default config loader, which resolves no extensionless
  specifier — every module it reaches resolves through package specifiers.
- No comments in source, no `any`/`as` (`@kobato/api/floor/utils/unsafe-cast`), kebab-case modules, no barrels.

## Commands

- `pnpm dev:public` (root) — dev server on 4322; it forwards to the workspace origin on 4321 by default or straight to
  the backend through `SAYAKA_KOBATO_RPC_URL`.
- `pnpm -C apps/sayaka build` / `node apps/sayaka/build/server/index.js` (needs `SAYAKA_KOBATO_RPC_URL`).
  `vite.config.ts` is one call to `frontEndConfig` (`@kobato/pack/vite/front-end-config`): port 4322, sayaka's own
  `__APP_*__` identity, the SSR server entry, the Hono dev host, and `routeWarmupPlugin` (`@kobato/warmup/plugin`)
  around the shared plugin list.
- `pnpm run sea:build` (root) builds the sayaka SEA binary too (`dist-sea/sayaka` + `sayaka.sha256`), covered by
  `pnpm run split:smoke --sea` together with `dist-sea/kobato`.
- `pnpm run split:smoke` — the two-process boot + perimeter smoke (`@kobato/pack`'s instance driver); `--sea` runs it
  against the binaries.

## Live-instance suites

- `tests/e2e/` and `tests/browser/` hold the PUBLIC-site HTTP e2e and real-browser journeys. Both run against the booted
  kobato+sayaka PAIR — the vitest e2e helpers live under `tests/e2e/` (plain `fetch` over
  `@kobato/pack/instance/client/*`; admin RPC talks to kobato's origin, every public URL and viewer RPC goes through
  sayaka's origin) and the Playwright journeys import the SHARED journey support from
  `@kobato/pack/instance/browser/{fixtures,journey,settings-api}`. The Playwright config
  (`tools/pack/playwright.config.ts`) runs two projects over one booted pair with `baseURL` = sayaka's origin, so the
  shared sign-in and staging helpers reach the admin through sayaka's forwarded families. Browser channel: bundled
  Chromium unless `KOBATO_BROWSER_CHANNEL` names another (`KOBATO_BROWSER_CHANNEL=chrome` drives the installed Google
  Chrome).
- Neither tree is registered in the Vitest project table — run them through `pnpm run sea:e2e` / `pnpm run sea:browser`
  (built binaries, managed pair boot) or `pnpm run test:browser` against `KOBATO_BROWSER_BASE_URL` with
  `KOBATO_BROWSER_ADMIN_EMAIL` / `KOBATO_BROWSER_ADMIN_PASSWORD`.
- A callback Playwright serializes into the page (`page.evaluate`, `page.waitForFunction`, `locator.evaluate`) runs
  without this module's imports: reference no module value inside it — `unsafeCast` included — and type the page through
  a type annotation, which is erased before serialization (`public-popups.spec.ts`'s `CaptureWindow`).
- Resource-route parity pins drive every relocated public resource and protocol through the stub-Kobato harness — the
  generic kobato stub is `@kobato/sdk/testing/stub-kobato` (`createStubKobato`, `installStubKobatoFetch`, the bootstrap
  fixture, the call log; the protocol handlers ride the REAL `createKobatoServerClient` transport over a stubbed
  `globalThis.fetch`), while sayaka's `tests/utils/stub-kobato.ts` keeps only the sayaka-specific request-context glue
  (`makeSayakaLoaderArgs`) — and pin the exact status codes, bodies, content types, cache headers, and ETags kobato
  answered when these were forwarded or served by its routers.
