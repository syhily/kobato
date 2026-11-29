# `@kobato/base` — the dependency floor

One package at `packages/base` holding eight directories: the five base directories (`utils`, `auth`, `distribution`,
`sanitize`, `lexical`), `i18n`, `settings`, and `catalog`. A module is `@kobato/base/<directory>/<module>`, and a module
inside the package imports another the same way — never relatively. Each directory is a cohesive family; nothing lands
at the root of `src/`, and no module moves directory. The test projects (`base-unit`, `base-snaps`) are defined in
`tools/test/src/projects/`.

The package's one kobato dependency is `@kobato/api`: its helpers consume the contract's floor vocabulary
(`@kobato/api/floor/...` — the settings sections and cache registries, the message catalogs and locale tables, the asset
vocabulary, the stored body's wire schemas, the role/security and URL/type-guard primitives). `@kobato/server`'s
`src/floor/` holds the server-only half of the old floor.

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

- `i18n`, `distribution`, and `sanitize` import no other directory.
- `utils` and `auth` may import `i18n`.
- `lexical` may import `utils`.
- `settings` may import `i18n` and the five base directories — never `catalog`.
- `catalog` may import `settings`, `i18n`, and the five base directories.
- Every directory may import the contract's floor vocabulary (`@kobato/api/floor/...`) — the package's one workspace
  dependency. No directory imports another `packages/*` module, kobato's own front-end packages, or an app.
  `tests/utils` is the fixture bucket: its helpers stage `i18n` and `settings`.

Outside the package, Inkling (`@kobato/inkling`) → api + ui + base. Wire vocabulary (per-domain Zod schemas + DTOs)
lives in `@kobato/api/contracts`.

## `utils/`

Pure isomorphic helpers with no domain knowledge: URL and slug primitives (`urls`, `slug`, `slug-char-map`), date/id/
memo/sampling helpers (`site-date`, `id`, `memo`, `sampling`), `theme-cookie`, `thumbhash`, the display `format` facade
(the ONE surface for user-visible dates/numbers/byte sizes/durations/DisplayNames — explicit locale + site time zone,
cached formatters), and `http-server-options` (`HTTP_SERVER_OPTIONS`, the frozen Node `http.ServerOptions` every Kobato
HTTP listener binds — kobato's `listenHono` and sayaka's `createHonoServer` — with a type-only `node:http` import and no
runtime dependency; the request deadline is application-level, so `requestTimeout` is `0`).

Never move back here: role/security, the trusted-proxy grammar, and the URL/type-guard primitives
(`@kobato/api/floor/{auth,utils}`); avatar URL rules and the Gravatar mirror policy (`@kobato/api/floor/assets`); `toc`
(`lexical/`); app identity (`distribution/app`); Zod helpers, comment entity parse/serialize, and the `Comments` summary
(`@kobato/api/contracts`); `is-bot` (`@kobato/api/client`); session sort (`apps/kobato/src/ui/sessions`).

The ThumbHash snapshot corpus stays in `tests/utils/fixtures/thumbhash/`.

## `auth/`

`network.ts` — `isBlockedFetchHost` / `isPrivateIp` (SSRF host and CIDR grammar) and `isValidPasskeyDomain` (HTTPS
public-RP rule); no dependencies. The role vocabulary, the password policy, and the trusted-proxy matching live with the
contract in `@kobato/api/floor/auth`.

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

The stored document body's storage facts the editor and the server share beside the contract's wire schemas:
`comment-schema.ts` (the COMMENT schema, `COMMENT_LIST_MAX_DEPTH`, `commentEditorStateTextLength`, and
`isCommentEditorStateBlank` — the blank and text-length gates the server's canonicalizer runs), `walk.ts` (the node
walk + plain-text reader), and `toc.ts` (`generateToC`, the table-of-contents tree builder over `MarkdownHeading`). The
full ARTICLE editor-state schema, the node-type whitelists, the dialect normalisation, the URL scheme policy, and the
stored heading shape live with the contract in `@kobato/api/floor/lexical` (ADR-0012 §1 — "the stored body's schemas are
floor vocabulary"): the contract validates with them, the editor (`@kobato/inkling`) and the server conform to them, and
none of the three depends on another for it.

- Pure and runtime-isomorphic: `zod` is the only runtime dependency, `lexical` a type-only one (devDependencies).
- Tests: `tests/lexical/unit/`.

## `i18n/`

`fallback-messages` (the shared fallback message catalog) and `format-message` (the React-free ICU formatter over a
caller-supplied message table — the browser counterpart of the server translator, fed from the bootstrap payload's
`i18n.messages`). The locale tables, the UI message catalogs (`messages/ui/*`), the catalog selectors and scope
vocabulary, the inkling label tables, and content-language live with the contract in `@kobato/api/floor/i18n`; the
server catalogs (`messages/server/*`) and their selectors in `@kobato/server/floor/i18n`.

- Imports no other directory. No React, no display formatting (that is `utils/format`).
- Tests: `tests/i18n/unit/` (`base-unit`). The WORKSPACE-canonical translator fixture (`makeTranslator`, `tZhCN`,
  `rootMatchesWithI18n`) lives in `@kobato/api/tests/utils/i18n.ts` — import it cross-package as
  `@kobato/api/tests/utils/i18n`, never keep a copy.

## `settings/`

The isomorphic settings-shell modules that hydrate and read the bundle the contract's sections compose.

- `sections` and the registry live with the contract: the 19 Section schemas/defaults, `types.ts`, the cache declaration
  layer, and the presentation/socials/rate-limit/timezone vocabulary are `@kobato/api/floor/settings`; the server-only
  half (secrets, app-localization, representation-scopes, the telemetry protocol) is `@kobato/server/floor/settings`.
- `csp.ts` is the single CSP builder (`buildCspHeader` / `siteUsesHttps`) shared by kobato's HTTP perimeter and sayaka's
  document perimeter; it derives every origin from the bundle's asset host and configured website and NEVER widens
  `connect-src 'self'`.
- `getters.ts` — the hydrated-bundle readers (`requireBlogSettingsSection` and its kin) the server SSR and the test
  fixtures share.
- `projection.ts` owns admin projections and their runtime schemas; loader shapes are `z.infer` derivatives, never
  parallel interfaces.
- `snapshot.ts` — the settings-bundle snapshot store (`BlogSettingsSnapshot`, the snapshot/hydrate/replace seam) the
  server hydration and the test setups reset through.
- Never server, db, web, UI, `catalog`, or React.
- Tests: `tests/settings/unit/` (`base-unit`). `tests/utils/blog-settings.ts` is the WORKSPACE-canonical settings
  fixture — import it cross-package as `@kobato/base/tests/utils/blog-settings`, never keep a copy.
  `tests/utils/setup/{unit,snaps}.ts` owns the shared projects' settings reset wrappers. Server write/hydration/secret
  tests remain in `packages/server/tests`.

## `catalog/`

`seo/` (a documented layer, the two-module exception to the three-sibling rule): `meta.ts` builds route meta over the
root loader's `matches` + `i18n` payload, falling back to the hydrated settings bundle and the shared fallback messages;
`og-image.ts` owns the OG image path grammar (`ogImagePathForSlug`). Consumers: the apps' route layers — sayaka's
`root.tsx`, `routes/`, and `seo/`, the workspace's `root.tsx` and `seo/` — plus the server's feed/OG renderers.
`@kobato/ui`, the workspace's `src/ui` tree, and the `@kobato/api` browser hooks never import it (pinned by
`apps/kobato/tests/arch/web-direction.test.ts`): route title/meta resolution stays in the app layer. The public read
models (`model.ts`) and the route-level listing loader data (`listing.ts`) live with the contract in
`@kobato/api/floor/catalog`; the detail/listing projections in `@kobato/server/floor/catalog`.

- Does not own oRPC inputs, mutation DTOs, database rows, React, or server queries; never depends on the api contracts.
- Runtime-isomorphic and React-free like every directory here; never an sdk.
- Tests: `tests/catalog/unit/` + `tests/catalog/snaps/` (`base-unit` / `base-snaps`). The workspace-canonical content
  fixture lives in `@kobato/api/tests/utils/catalog.ts`.

## Client API usage

UI calls `orpc.<group>.<domain>.<resource>.<verb>(flatInput)` (`group` is `public` / `account` / `admin`) — single flat
input, no `{ body, query, params }` buckets; errors arrive as `ORPCError('CODE', { message })` rejections.
