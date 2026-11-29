# `@kobato/base` — the dependency floor

One package at `packages/base` holding nine directories: the six base directories (`utils`, `auth`, `assets`,
`distribution`, `sanitize`, `lexical`), `i18n`, `settings`, and `catalog`. A module is
`@kobato/base/<directory>/<module>`, and a module inside the package imports another the same way — never relatively.
Each directory is a cohesive family; nothing lands at the root of `src/`, and no module moves directory. The test
projects (`base-unit`, `base-snaps`) are defined in `tools/test/src/projects/`.

## Umbrella rules (every directory)

- **Runtime-isomorphic, React-free.** No `node:*` value imports, no DOM-only APIs, no direct `process.env`, no
  `console.*`, no React (components, hooks, JSX, or `react`/`react-dom` value OR type imports) —
  `apps/kobato/tests/arch/base-react-free.test.ts`. The one sanctioned node dependency is `@kobato/base/sanitize`'s
  `engine.node.ts` (jsdom), swapped to `engine.browser.ts` in the client bundle.
- **Junk-drawer guard.** A module lands in this package only with a REAL cross-package consumer (two or more product
  packages) or inside an already-cohesive directory family. A single-consumer module belongs to that consumer.
- **Direct source imports, no barrels.** Consumers import `@kobato/base/<directory>/<module>` — the `.ts` file under
  `src/`; specifiers omit the extension. No re-exports, no `index.ts`. `exports` maps `./*` onto `src/` and `./tests/*`
  onto `tests/` with explicit `.ts` targets because Vite's config loader hands this package to plain Node (root
  `AGENTS.md`, import conventions).
- **Error handling.** No logger here: throw, and let the boundary catch and log.

## Direction

Pinned at directory level by `apps/kobato/tests/arch/package-dag.test.ts`:

- `i18n` imports no other directory.
- `utils` and `auth` import `i18n` only.
- `assets`, `distribution`, and `sanitize` import no other directory.
- `lexical` imports `utils` only (`unsafe-cast` — the one sanctioned edge among the six base directories).
- `settings` imports `i18n` and the six base directories — never `catalog`, never `@kobato/api`.
- `catalog` imports `settings`, `i18n`, and the six base directories — never an sdk.
- No directory imports the contract (`@kobato/api`), kobato's own front-end packages (`@kobato/ui`, `@kobato/inkling`),
  another `packages/*` module, or an app. `tests/utils` is the fixture bucket: its helpers stage `i18n` and `settings`.

Outside the package, Inkling (`@kobato/inkling`) → ui + base. Wire vocabulary (per-domain Zod schemas + DTOs) lives in
`@kobato/api/contracts`.

## `utils/`

Pure isomorphic helpers with no domain knowledge: URL and slug primitives (`urls`, `safe-url`, `url-schema`, `slug`),
date/id/memo/sampling helpers, `theme-cookie`, `thumbhash`, type guards, the display `format` facade (the ONE surface
for user-visible dates/numbers/byte sizes/durations/DisplayNames — explicit locale + site time zone, cached formatters),
and `http-server-options` (`HTTP_SERVER_OPTIONS`, the frozen Node `http.ServerOptions` every Kobato HTTP listener binds
— kobato's `listenHono` and sayaka's `createHonoServer` — with a type-only `node:http` import and no runtime dependency;
the request deadline is application-level, so `requestTimeout` is `0`).

Never move back here: role/security and the SSRF/passkey network boundary (`auth/`); `toc` (`lexical/`); avatar URL
rules and the Gravatar mirror policy (`assets/`); app identity (`distribution/app`); Zod helpers, comment entity
parse/serialize, and the `Comments` summary (`@kobato/api/contracts`); `is-bot` (`@kobato/api/client`); session sort
(`apps/kobato/src/ui/sessions`).

The ThumbHash snapshot corpus stays in `tests/utils/fixtures/thumbhash/`.

## `auth/`

Isomorphic authentication and identity primitives.

- `roles.ts` — role vocabulary, ordering, role label message ids.
- `security.ts` — password policy (length bounds, the bcrypt 72-byte ceiling + `passwordWithinBcryptLimit`, complexity
  regex) and Web Crypto token/email primitives. The Zod factory `newPasswordSchema` lives in
  `@kobato/api/contracts/account/self` so wire inputs single-source it.
- `network.ts` — `isBlockedFetchHost` / `isPrivateIp` (SSRF host and CIDR grammar) and `isValidPasskeyDomain` (HTTPS
  public-RP rule); no dependencies. Generic URL formatting stays in `utils/safe-url`.
- `trusted-proxy.ts` — `isValidIp` / `isValidTrustedProxyEntry` / `matchesTrustedProxy` (strict IP grammar and IPv4 CIDR
  trusted-proxy matching); no dependencies. Deliberately separate from `network.ts`'s permissive SSRF parser.
- No session persistence, HTTP guards, React, database, or server-only flows. `escapeHtml` belongs to `sanitize/`.

## `assets/`

Site-owned asset vocabulary: `asset-url` (the ONE asset-URL path grammar — `STORAGE_ROUTE_PREFIX`,
`EMBEDDED_FONT_ROUTE_PREFIX`, `parseAssetUrlPath`, `isOnSiteOrigin`; forward and inverse both derive from it, never
re-implement a fragment), `images` (image kinds, friend-poster host paths/retargeting, `siteOwnedStorageSrc`,
`getImageUrl`), `avatar` (site-wide avatar rule + the `AVATAR_SOURCES` chain), `gravatar` (mirror-host allowlist, preset
URLs, `isAllowedMirrorUrl` — URL policy only; SSRF/DNS enforcement stays in the server), `fonts` (`ResolvedFont(s)`, the
root-loader font payload).

- No storage backend knowledge (drivers and the CDN template live in `@kobato/server/src/domains/storage` /
  `src/infra/storage`); no React; no other-directory import.

## `distribution/`

Build-time identity and distribution-artifact contracts shared by the runtime and the packaging tools. No
other-directory import; no Node runtime, filesystem, packaging implementation, RPC DTOs, or React.

- `app.ts` — the compile-time `__APP_*__` application identity.
- `sea-assets.ts` — the only owner of SEA embedded-asset keys and codec vocabulary (writers in `@kobato/pack`, readers
  in `@kobato/server` and the two apps): kobato's SPA rides `client/`, sayaka's public-site build rides `sayaka-client/`
  (the sayaka binary embeds only that prefix plus its manifest), drizzle keeps `drizzle/`, natives `natives/` +
  `natives-meta/`, observability `observability/`, and the embedded worker bundles `worker/`.
- `route-warmup.ts` — client-manifest shape, sentinel, and warmup exclusion patterns shared by build, SSR, and browser
  idle loading.
- `warmup-manifest.ts` — the `warmup-manifest.json` contract, `{ version, tier1, tier2 }` (parse/validate/chunk walk),
  written by the build plugin in `tools/pack` and read by the public site's SSR reader
  (`apps/sayaka/src/server/warmup-manifest.ts`); the workspace warms no routes.
- Tests: `tests/distribution/unit/`. SEA writer/reader pins live in `tools/pack/tests/unit/sea/`; asset-key pins in
  `apps/kobato/tests/arch/`.

## `sanitize/`

The isomorphic DOMPurify stack — the single reason SSR and hydration bytes cannot drift. `config` (per-strategy
allowlists, incl. the server-only `feed` / `comment-email` strategies and the web `comment` strategy), `purify-core`
(every behavioral rule), `sanitize-html` (`sanitizeHtmlString` / `sanitizeHtml`), the engine bindings (`engine.node.ts`
— jsdom; `engine.browser.ts`), `escape-html` (the one `escapeHtml` for attribute-safe interpolation).

- No other-directory import (dompurify + jsdom are the only externals, both devDependencies).
- `engine.node.ts` is the ONE node exception in the package; the `sanitize-html-engine-alias` vite plugin swaps it to
  `engine.browser.ts` in the client bundle (`apps/kobato/tests/arch/client-bundle.test.ts`).
- Tests: `tests/sanitize/unit/` — parity, node, and browser engine suites.

## `lexical/`

The stored document body's wire vocabulary (ADR-0012 §1 — "the stored body's schemas are floor vocabulary"): the zod
schemas a contract validates a post, page, or comment body with and the storage facts beside them — `schema.ts` (the
full ARTICLE editor-state schema), `comment-schema.ts` (the COMMENT schema, `COMMENT_LIST_MAX_DEPTH`,
`commentEditorStateTextLength`, and `isCommentEditorStateBlank` — the blank and text-length gates the server's
canonicalizer runs), `node-whitelist.ts` (the FULL/COMMENT node-type sets and the kobato host-card node types),
`walk.ts` (the node walk + plain-text reader), `dialect.ts` (compact↔full parity normalisation), `sanitize-url.ts` (the
stored-model link/media URL scheme policy), `headings.ts` (`MarkdownHeading`, the stored heading shape), and `toc.ts`
(`generateToC`, the table-of-contents tree builder over `MarkdownHeading`). The contract validates with them, the editor
(`@kobato/inkling`) and the server conform to them, and none of the three depends on another for it.

- Pure and runtime-isomorphic: `zod` is the only runtime dependency, `lexical` a type-only one (devDependencies); the
  one reach is `utils/unsafe-cast` (the sanctioned cross-directory edge). Nothing from Inkling — the remaining headless
  readers (`collect`, `artifacts`, `equivalence`, `cards/`) stay in the editor.
- Tests: `tests/lexical/unit/`.

## `i18n/`

The locale layer: `locales` (the four supported tags, alias normalization, `og:locale` spelling, endonyms),
`content-language` (author metadata, never a UI-locale selector), `messages/ui/*` + `messages/server/*` (English defines
the message-id types; the other three `satisfies` them), `catalog` + `catalog-scope`, `fallback-messages`,
`format-message` (the React-free ICU formatter over a caller-supplied message table — the browser counterpart of the
server translator, fed from the bootstrap payload's `i18n.messages`), and `inkling-labels/*` (the editor chrome's flat
label tables).

- Imports no other directory. No React, no display formatting (that is `utils/format`).
- `uiMessagesForScope(locale, scope)` is memoized and frozen; public scope is the `PUBLIC_MESSAGE_PREFIXES` allowlist
  (`apps/kobato/tests/arch/public-message-namespaces.test.ts`). The `inkling-labels` aggregator is a server-only value
  import; no client module statically imports a table (`apps/kobato/tests/arch/client-bundle.test.ts`).
- Tests: `tests/i18n/unit/` (`base-unit`) — key parity + ICU shape parity (`catalog.test.ts`, `inkling-labels.test.ts`)
  and translation completeness (no blank value, no value identical to the English baseline, no Chinese in the baseline)
  over ui, server, and inkling (`catalog-completeness.test.ts`; a key that legitimately keeps the English text is listed
  there, never left implicit). `tests/utils/i18n.ts` is the WORKSPACE-canonical translator fixture (`makeTranslator`,
  `tZhCN`, `rootMatchesWithI18n`) — import it cross-package as `@kobato/base/tests/utils/i18n`, never keep a copy.

## `settings/`

The isomorphic settings model and its single source of truth.

- `sections/<section>.ts` owns each Section's read schema, pure defaults, write-shape schema, scope, and bundle slot;
  `sections/registry.ts` composes the 19 Sections and owns scope lookup. `types.ts` derives the Section aliases,
  `SettingsBundle`, and `BlogSettingsBundle` from `SECTION_REGISTRY` — never add hand-written setting-shape twins.
- Read schemas stay migration-tolerant: strict write rules must not silently reject legacy rows during hydration. The
  server's `domains/settings/sections/registry.ts` adds server-only write validation; persistence, encryption, merge,
  and install flows stay in `@kobato/server`.
- `secrets.ts` owns `SECRET_FIELDS`, `declareSecret`, redaction, and mask metadata; encryption and secret-preserving
  writes stay server-side. `projection.ts` owns admin projections and their runtime schemas; loader shapes are `z.infer`
  derivatives, never parallel interfaces.
- `csp.ts` is the single CSP builder (`buildCspHeader` / `siteUsesHttps`) shared by kobato's HTTP perimeter and sayaka's
  document perimeter; it derives every origin from the bundle's asset host and configured website and NEVER widens
  `connect-src 'self'`.
- `telemetry/` is the observability protocol layer: the browser-safe RUM bootstrap (relay placeholder token; the client
  identity schema is `sections/observability.ts`) and the OpenObserve stream/metric/pipeline identity. The intake path
  and SDK proxy URL builder belong to `@kobato/api`; runtime SDK adapters stay with their consumers. No OpenTelemetry
  SDK, OpenObserve client, Docker, retention mutation, or server config.
- Admin navigation display metadata belongs to the workspace admin UI (`apps/kobato/src/ui`), not this directory.
- `cache-registry.ts` + `cache-bucket.ts` are the cache DECLARATION layer, never a storage plane: one `CacheDeclaration`
  per bucket (stable `id` = the directory under `<storage.data>/cache`, UI-message-id `labelId`/`descriptionId`, default
  prefix/TTL, `tunable` flag); `cache-bucket.ts` derives the `CacheBucketId` union, `CACHE_BUCKET_IDS`, tunable
  fallbacks, and the reserved read-only buckets from the registry — never hand-synced. No file store, L1 memory store,
  eviction, or lifecycle logic here — those live in `@kobato/server/src/infra/cache`. The admin `cache` Section
  (`sections/cache.ts`) and the admin clear-cache contract read the declarations.
- Never `@kobato/api`, server, db, web, UI, `catalog`, or React.
- Tests: `tests/settings/unit/` (`base-unit`). `tests/utils/blog-settings.ts` is the WORKSPACE-canonical settings
  fixture — import it cross-package as `@kobato/base/tests/utils/blog-settings`, never keep a copy.
  `tests/utils/setup/{unit,snaps}.ts` owns the shared projects' settings reset wrappers. Server write/hydration/secret
  tests remain in `packages/server/tests`.

## `catalog/`

The public content read model and presentation metadata used by SSR, public/admin rendering, wire output schemas, and
the server's feed/OG renderers.

- `model.ts` — public post/page/taxonomy/friend/comment shapes, listing-card/detail-shell read models, and the richer
  `Post`/`Page` catalog records (`bodyHtml`/`bodyState`/`imageSources`/revision columns).
- `projection.ts` — pure `toClientPost` / `toListingPostCard` / `toDetailPostShell` / `toDetailPageShell` /
  `toSidebarPostLink` projections.
- `listing.ts` — route-level listing loader data (SEO metadata + request identity).
- `seo/` (a documented layer, the two-module exception to the three-sibling rule): `meta.ts` builds route meta over the
  root loader's `matches` + `i18n` payload, falling back to the hydrated settings bundle and the shared fallback
  messages; `og-image.ts` owns the OG image path grammar (`ogImagePathForSlug`). Consumers: the apps' route layers —
  sayaka's `root.tsx`, `routes/`, and `seo/`, the workspace's `root.tsx` and `seo/` — plus the server's feed/OG
  renderers. `@kobato/ui`, the workspace's `src/ui` tree, and the `@kobato/api` browser hooks never import it (pinned by
  `apps/kobato/tests/arch/web-direction.test.ts`): route title/meta resolution stays in the app layer.
- Does not own oRPC inputs, mutation DTOs, database rows, React, or server queries; never depends on the api contracts.
- Imports `settings`, `i18n`, and the six base directories (values — including `lexical` for the stored body and heading
  shapes); `MetaDescriptor` (type-only). Runtime-isomorphic and React-free like every directory here; never an sdk.
- Tests: `tests/catalog/unit/` + `tests/catalog/snaps/` (`base-unit` / `base-snaps`). The workspace-canonical content
  fixture lives in `@kobato/api/tests/utils/catalog.ts`.

## Client API usage

UI calls `orpc.<group>.<domain>.<resource>.<verb>(flatInput)` (`group` is `public` / `account` / `admin`) — single flat
input, no `{ body, query, params }` buckets; errors arrive as `ORPCError('CODE', { message })` rejections.
