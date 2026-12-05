# Server conventions

`packages/server/src/` (`@kobato/server`) knows no frontend framework: no `react-router`, no `createSsrCaller`, no
document rendering — every frontend caller reaches the apiRouter over HTTP (`/rpc/*`). Of kobato it imports only
`@kobato/db`, `@kobato/api`, and `@kobato/document` through `/headless` (the stored document model — never the editor,
never the sdk). It owns the backend's boot sequence (`bootstrap/start-kobato.ts`) and the API Hono app
(`http/kobato-app.ts`); the workspace is `apps/kobato`'s, mounted through `startKobato`'s `mount`.

## Layer graph (`apps/kobato/tests/arch/server-layers.test.ts`)

- Only `bootstrap/` may know every layer; `startKobato` is the composition root and nothing inside the package imports
  it. Importing `bootstrap/db-lifecycle` boots nothing — the engine opens only inside `bootDatabase()`, which is
  explicit, idempotent, one shared promise per process (a rejected boot is dropped so the next call retries) and also
  runs the migration, guarded by the `MIGRATIONS_RAN` dev-host flag. `startKobato` awaits it before anything binds,
  wraps the app's fetch handler (`http/leaked-response.ts`), listens (or adopts the host's HTTP server), then runs the
  ordered `BOOT_STEPS` table (`bootstrap/boot-steps.ts` holds the step vocabulary and `runBootSteps`) — secrets
  migration, settings refresh, comment backfill, hydration, observability runtime, provisioning, retention, the job
  registry, the setup token, the process pool, and the running phase — in that order; a failing step rejects, later
  steps do not run, and a step detached today stays detached. The `once` steps (secrets, refresh, backfill, job
  registry) ride the dev-host run-once flag (`infra/dev-host-state.ts`), never `import.meta.hot.data`, which no module
  under the package reads; the scheduler modules still self-register through their side-effect imports. The engine
  lifecycles (`db-lifecycle`, `analytics-lifecycle`) are the one `bootstrap/` seam the request pipeline and the
  analytics controllers reach.
- `floor/` is the server's half of the contract vocabulary: the detail/listing projections, the server message catalogs,
  secrets (`SECRET_FIELDS`, redaction), app localization, representation scopes, and the telemetry identity. It imports
  nothing from `infra/`, `domains/`, `http/`, `render/`, or `bootstrap/`; every other layer may import it. The
  settings-bundle snapshot store and its readers are `floor/settings/snapshot.ts`; the pure readers that take an
  explicit bundle are the contract's (`@kobato/api/floor/settings/getters`).
- `infra/*` imports nothing from `domains/`, `http/`, or `render/`; `domains/*` import nothing from `bootstrap/*` —
  wiring goes through `wire*` seams and background jobs self-register on `infra/job-registry`. Controllers and pipelines
  orchestrate only — logic stays in `domains/<x>/service.ts`, and their `@kobato/db/*` imports are type-only, never
  values (`apps/kobato/tests/arch/server-layers.test.ts`); `render/*` never persists. A domain's `repos/**` is private
  (`apps/kobato/tests/arch/server-public-surface.test.ts`); domain imports stay acyclic — a cycle resolves through an
  injected parameter wired by the caller. A file belongs to exactly one root.
- `drizzle-orm` is a test-only devDependency. No barrel `index.ts`, no `*.server.ts` suffix; `*.controller.ts` only for
  router-owning controllers; every module under `http/pipelines/` is a content read pipeline or a rule the pipelines
  share.
- `infra/` conventions live in `src/infra/AGENTS.md`; `src/domains/{backup,storage,fonts,observability}/AGENTS.md` cover
  their domains.

## domains/

One folder per business domain: cohesive modules at the domain root, with `services/` and `repos/` subdirectories where
a domain has them. Strata: Core (`content`, `posts`, `pages`, `settings`), Feature (`auth`, `users`, `comments`,
`taxonomies`, `images`, `assets`, `fonts`, `music`, `friends`, `newsletter`, `webmentions`, `notifications`), Platform
(`analytics`, `audit`, `backup`, `update`, `storage`) — Platform services are leaves, and `update/` must close the
listen socket before spawning its replacement.

- `notifications/`: creation fans out `notification_recipient` rows (unread = `readAt IS NULL`); recall is a soft delete
  (stamps only where NULL, every read filters it, audits fire only on the first call); `direct` is always replyable,
  `admin` never, `broadcast` only for non-admin recipients (a reply forks a new `direct` thread); reads and replies gate
  on `isThreadParticipant`; broadcasts never email.
- `comments/`: the wire `body` is the Markdown source. `services/canonicalize.ts` parses it through the document model's
  `markdownToCommentState`, gates it, and stores the prerendered `content` HTML beside the unchanged Markdown; the
  preview procedure is the same render without persistence on its own keyed budget. Legacy Lexical rows convert through
  `services/comment-body.ts` and are backfilled in id-ordered CAS pages at boot.
- Outbound webmentions are `webmention_outbox` rows (UNIQUE(source, target)) driven by a sequential single-worker loop:
  `sent` rows never re-send; a republish only raises `nextRetryAt`.

## http/

The perimeter only: the middleware pipeline, the oRPC mount, the controllers, and the content pipelines. There is no
`resources/` directory and kobato serves no Hono resource — the `/api` registry is empty and stays empty
(`apps/kobato/tests/arch/api-resource-surface.test.ts`).
`createKobatoApp({ mount?, installGate?, cookieExemptPrefixes? })` runs the pipeline (install gate, CSRF, body limits,
request context) and hands the app to `mount`; with no mount it is a bare API shell serving `/rpc/*`, `/health`, and
`/ready`. `listenKobato(app)` is the production listener over `infra/http/listener.ts`'s `listenHono` — the package's
one `@hono/node-server` `serve()` call site, binding `HTTP_SERVER_OPTIONS` from
`@kobato/api/floor/utils/http-server-options` (the one source both Kobato listeners bind). `requestTimeout: 0` there
because the application owns the deadline: the Hono `requestTimeout` middleware (30 s) covers every non-RPC path, while
`/rpc/*` is the `TimeoutHandlerPlugin`'s — its timeout is `kobatoRpcTimeoutMs(procedure)` in `orpc-base.ts` (a
procedure's declared `requestTimeoutMs`, else 30 s), read from the matched procedure's meta so no path table exists, and
`kobatoTimeoutInterceptor` turns the resulting signal abort into 503 `error.api.timeout`. The middleware and the
body-limit middlewares rebuild the request as `new Request(raw.url, …)` — never `new Request(raw, …)`, which throws on
`@hono/node-server`'s lightweight requests — with the inbound signal preserved. The pipeline keeps the static
`secureHeaders` CSP (`overwrite: false`, so a handler-set nonce policy survives), the conditional HSTS header, and the
static-asset `cache` middleware; there is no per-request dynamic CSP — kobato renders no documents.

- Controllers mirror the `apiRouter` groups one-to-one; only the route-less shared factories are excepted. The promoted
  interaction domains implement in `controllers/public/` (`likes` / `friends` / `newsletter` on `implementPublic`,
  `notifications` and the own-comment writes on `implementAuthed`); the "my comments" reads stay under `account`.
- Every former resource is a procedure pair. Feeds, the sitemap, the OG/calendar/avatar images, and the branding assets
  keep their keyed `resource` rate limits, `through()` caching, and ETag fingerprints. The streaming families answer a
  200/206 as a bare `ReadableStream` (status and header profile on `context.responseHeaders`, marked with
  `RESOURCE_STREAM_HEADER`) while 304/302/416 ride the media envelope; `http/media-resource.ts` is the shared
  byte-range/conditional builder with exact ETag equality — over a stored file (`mediaFileAnswer`) or an in-memory body
  such as a cached image variant (`mediaBodyAnswer`) — and `mediaAnswerOutput` is the one stream-to-wire emit.
  Public-key invariants are load-bearing: a storage procedure serves only keys under `images/`, `musics/`, `branding/`
  with no dot segments; a font procedure only keys that survive `parseAssetUrlPath` with the embedded-font prefix; a
  branding procedure only the exact `ASSET_ROUTES`. The inbound protocols are procedures too — `webmentions.receive`
  keeps its IP rate limit and validates the domain schema inside the handler; `observability.rumIntake` keeps the relay
  gate, track validation, caps, token injection, and the upstream call.
- Two URL surfaces, never conflated: the route `method`/`path` metadata is a REST-style compatibility record that must
  never drift and is never served; the `/rpc/{public,account,admin}/*` transport URLs derive from the router tree keys
  and are the only transport. oRPC v2's nested client nodes are functions, so a tree key naming a `Function.prototype`
  member (`apply`, `call`, `bind`, …) is shadowed on every client — `friends.apply` → `friends.submit` and
  `admin.update.apply` → `admin.update.start` are the two renames the upgrade forced. oRPC v2 rejects GET by default:
  `isAllowedKobatoRpcMethod` opens GET only for procedures whose route record declares it (the download link and
  music-proxy `?data=` transports), `GetMethodCsrfProtectionHandlerPlugin` rejects cross-site top-level navigations,
  `SignalSyncHandlerPlugin` aborts the request signal when a client stops reading a streamed response (and ends the body
  when the signal aborts), `TimeoutHandlerPlugin` owns the RPC deadline, and `RateLimitHandlerPlugin` stamps
  `RateLimit-*`/`Retry-After` from the checks the rate-limit middlewares report — the wire format (`{ json, meta }`
  bodies, `?data=` query envelope) is v2's.
- Sign-in and install are anonymous ceremonies with their own rate limits: controllers adapt permissive wire inputs to
  the domain schemas, re-validate every `redirectTo` with `safeRedirectPath`, and move flow cookies onto
  `context.responseHeaders` — never the wire output. CSRF failures surface as FORBIDDEN with `error.api.csrfFailed`.
  `authFlowValidationError` surfaces the first issue carrying an authored catalog id and answers the flow's own copy for
  a Zod default issue (`isZodMessageId`): a tampered request never trades the flow's wording for validation detail.
- The content pipelines orchestrate; they return the wire signal union (`ContentRedirectSignal` for 301/302) and throw
  `ORPCError('NOT_FOUND')` through `http/content-not-found.ts` (`contentNotFound()`, the single definition). Nothing
  under `domains/**`, `http/pipelines/**`, or `http/controllers/**` imports `react-router` or throws a `Response` for
  control flow. A served document records exactly one page view, a 304 never; sidebar "random" widgets are DETERMINISTIC
  per representation (a per-request CSPRNG would break the ETag).
- The six anonymous document reads (`content.home`, `posts.list`, `categories.list`, `archives`, `posts.bySlug`,
  `pages.bySlug`) run their database load through `http/rpc-cache.ts`'s `rpcReadCache`: an oRPC `CacheStore`
  (`MemoryCacheStore`, held by `infra/cache/rpc-store.ts`) keyed by procedure, input, locale, the listing/detail
  representation revision, and the site calendar day (midnight rotation stays exact), tagged `content`, TTL 60 s
  (listings carry a 120 s stale-while-revalidate window), bypassed for signed-in viewers; page-view tracking and the
  ETag/304 decision stay OUTSIDE the cached segment, and search, bootstrap, and comments never enter it.
  Content-mutating admin procedures (post/page delete/restore/unpublish/upsertMeta, `publishLatest` — never `saveDraft`
  — and the taxonomy/friend writes) cross the one `contentWrite` seam from `http/rpc-cache.ts`, which injects the cache
  store and revalidates the `content` tag, and `wipeCacheForRestore` plus the admin clear-all reset it
  (`apps/kobato/tests/arch/rpc-content-cache.test.ts`). The `through()` bucket cache is untouched.
- `buildCspHeader` (`@kobato/api/floor/settings/csp`) is the single CSP builder and never widens `connect-src`; the
  OpenObserve origin appears in no policy, document, or CORS entry — the browser RUM relays through sayaka's same-origin
  intake handler.

| Factory           | Leading middlewares                          | Use for              |
| ----------------- | -------------------------------------------- | -------------------- |
| `implementPublic` | `domainErrorGuard`                           | Anonymous procedures |
| `implementAuthed` | `requireAuth` + `domainErrorGuard`           | Any logged-in user   |
| `implementAuthor` | `requireRole('author')` + `domainErrorGuard` | Authors and admins   |
| `implementAdmin`  | `requireRole('admin')` + `domainErrorGuard`  | Admins only          |

The `/rpc/*` CSRF double-submit validation rides oRPC's post-routing `interceptors` (`kobatoCsrfInterceptor` in
`orpc-base.ts`, mounted on the RPCHandler in `app.ts`): it runs before the body is decoded, reads the resolved
procedure's `~orpc.meta.kobato` (`publicRead` / `csrfExempt`) directly — no derived path table — and honors the
settings-driven `security.csrf.exemptPaths` prefixes and the `security.csrf.enabled` kill switch. Anonymous sessions
validate against the stateless `__csrf` token, and a failure answers `FORBIDDEN` / `error.api.csrfFailed` through the
RPC error envelope. `request/public-read-rpc-path.ts` stays as the cookie-minting derivation only (the anonymous
`__csrf` mint on public-read RPC paths regardless of method, in `request-context`); the frozen sets live in
`@kobato/api`'s meta tests, and eligibility is never inferred from the HTTP method.

### Contract-first procedures

- A procedure is declared once in `@kobato/api` and implemented through the `implement{Public,Authed,Author,Admin}`
  factories in `orpc-base.ts`, built on oRPC v2's public `implement(contract)` chain. `.router()` accepts only a tree
  matching the contract (shape, schemas, completeness), and `apiRouter` satisfies
  `ContractImplementation<typeof apiContract>`; the route-brand fail-closed (every leaf declared through
  `defineProcedure`) lives in `@kobato/api`'s composition root (`apiContract satisfies ContractRouteDeclarations<...>`).
  A limiter that must run before input parsing rides the implementer; `contract-implementation.ts` takes `.router()`
  from a middleware-free implementer over the same contract, so the chained children's handlers embed the shared
  middlewares exactly once and `.router()` composes the tree as built — a leaf procedure exported straight from
  `.handler()` carries its guards the same way.
- Adding an endpoint: schema in `@kobato/api/contracts/<group>/<domain>.ts` (never inline; vocabulary a second audience
  needs lives in the lower audience layer) → declare in `@kobato/api/rpc/<group>/` → implement on the right base →
  register in `apiRouter` and the group composition root in `@kobato/api`.
- `requestTimeoutMs`, `requestBodyLimit`, `installGateExempt`, and `telemetryExcluded` are declared on the procedure and
  derived through `@kobato/api/rpc/metadata` — no parallel Hono or browser path lists. A longer timeout is declared only
  when the legitimate client can exceed the default (an interactive admin upload over a slow link, an in-request long
  job); a relay hop whose caller buffers the body first keeps the default. The body-limit middlewares accept chunked
  bodies — the sayaka forwarder strips `content-length`, so every forwarded bodied request arrives chunked.
- A multi-column field-update input is declared in `@kobato/api/contracts` as `z.object({ id: idString, ...fields })`
  with no helper — a nullable column is spelled `z.union([<column schema>, z.null()]).optional()` — and the handler
  splits it with `splitMergePatch(input)` from `@kobato/api/contracts/primitives` —
  `apps/kobato/tests/arch/merge-patch-controllers.test.ts`.
- The shared content metadata fields (everything a post and a page row carry: slug through publishedAt) are declared
  once in `@kobato/api/contracts/admin/content-admin-base`; `MetaRowBase` / `UpsertMetaInputBase` derive from its DTO
  and schema-input shapes, so row/input optionality follows the wire. The `upsertMeta` controllers map wire → domain
  structurally — `metaWriteInputFromWire` rests over the schema fields and transforms only `publishedAt` (with
  `metaDateFromWire` for the entity date extras) — so a new shared field crosses that boundary automatically, pinned by
  the shape-driven key-set test beside `domains/content/schemas/meta-fields.ts`. `toAdminMetaDto` projects rows through
  the explicit `contentMetaDtoFields`, whose required DTO types fail compilation when a shared field is missing. Entity
  extras (post visible/category/tags/alias/pinnedAt, page showFriends) stay explicit in their descriptors and
  controllers; `entities/mutate.ts` keeps the explicit create/update write maps with their per-field defaults and
  coalescing over the optional domain input.
- No business logic in handlers: throw localized errors through `localizedOrpcError`, or build the envelope with
  `descriptorWireError`; services never throw `HTTPException`. The one error module is `infra/http/errors.ts`: throw
  sites speak its vocabulary — `DomainError`/`ActionFailure` carrying an `ErrorMessageDescriptor`
  (`descriptorFor('<id>', params)` or the code's default descriptor from the English catalog — never raw copy: a
  programmer invariant answers the default descriptor, or a typed key that carries its detail as params).
  `rawMessageDescriptor` is that module's own passthrough for text kobato did not author — a descriptor-less wire, a
  framework exception, a library message — and `apps/kobato/tests/arch/server-layers.test.ts` holds the exact set of
  modules that reference it, so a throw site carries `descriptorFor(…)` or the code's default descriptor.
  `toWireError(error, translator)` turns a thrown error into the wire — status, code, the summary message (issues joined
  with the locale separator and paths), and the data — and `isKnownError(error)` covers the kinds it recognises; an
  emitter that holds no thrown error builds the same envelope straight from a descriptor with `descriptorWireError`. v2
  errors carry no per-instance status — codes map to HTTP statuses through oRPC's `COMMON_ERROR_STATUSES`
  (`keyof typeof COMMON_ERROR_STATUSES` is the `OrpcErrorCode` union in `orpc-base.ts`, and `codeForStatus` is a reverse
  lookup over that table: every status in it maps to its own oRPC code — 501 answers `NOT_IMPLEMENTED`, 504 answers
  `GATEWAY_TIMEOUT` — while any other status follows the default rule ≥500 → `INTERNAL_SERVER_ERROR`, else
  `BAD_REQUEST`), and the module-private `CODE_MESSAGE_IDS` is the 7-code subset a domain may throw, each code paired
  with the default message id a descriptor-less `DomainError` answers, so a `DomainError`'s code crosses the guard
  unchanged — a new domain code must exist in `COMMON_ERROR_STATUSES` or it answers 400; an `ActionFailure`'s code
  derives from its status via `codeForStatus`. Error copy is a typed descriptor, never prose, and `ORPCError.data` is
  `{ descriptor, issues }`. `start-kobato` installs `installZodMessageIds()` once per process, so a message-less Zod
  issue already carries its `validation.zod.*` id with params and reaches the wire through
  `messageDescriptor(issue.message, zodIssueParams(issue))` — the same path as a schema author's catalog id — and only
  raw author prose passes through `error.api.rawMessage`. oRPC narrows the issues it attaches to an input-validation
  error to `message` + `path`, so `orpcValidationIssues` reads the full issues from the error's `ValidationError` cause,
  where the interpolation values still are. Operator-facing copy built around one issue takes its English text from
  `zodIssueText(issue)`, never a message id; diagnostics that must stay English word for word (the config file) pass
  `z.locales.en().localeError` per parse. No ad-hoc Hono command, query, upload, or download route bypasses `apiRouter`
  — JSON, files, binary streams, event iterators, and external protocols are procedures.

## render/, sessions, databases

- `render/` produces strings, buffers, or responses and never persists; feed and calendar cache keys include the locale,
  `APP_VERSION`, and the scope revision, and renderers receive the request context's PINNED settings bundle — never a
  second snapshot read.
- One perimeter middleware derives the canonical `RequestContext` (session, viewer, address, db, CSP nonce, pinned
  settings and localization); both getters share one lazy capture and the `/rpc/*` mount hydrates settings before the
  first read. Anonymous requests get the `__csrf` double-submit cookie minted on safe methods (unless the path is under
  the mounting app's `cookieExemptPrefixes`) and, regardless of method, on every public-read RPC path. Same-session
  mutations call `markSessionDirty()`; the middleware commits `Set-Cookie` after the response — the only commit point —
  and `HandlerContext.responseHeaders` is merged in by the `/rpc/*` mount. `HandlerContext` is derived from
  `RequestContext` at the type level, so a new fact fails to compile until it is projected. The session container is
  Kobato-owned over `infra/http/signed-cookie.ts`; its cookie wire format is byte-compatible with the historical React
  Router one in both directions (oracle suites in `tests/unit/server/domains/auth/`), and a signed sid with no live row
  starts a FRESH session.
- Two embedded engines, zero services. Server source never imports `node:sqlite`/Drizzle, constructs SQL, or touches a
  native client: it passes the opaque `Database`/`DatabaseHandle` tokens to `@kobato/db/sqlite/operations/*`, and every
  transaction runs inside a db operation with sync callbacks (`db.transaction(async …)` is a compile error). Analytics
  go through the single telemetry perimeter `domains/analytics/services/analytics-sql.ts::runAnalyticsQuery`, and every
  analytics read enters through one module, `domains/analytics/services/queries.ts`, taking a resolved
  `ResolvedAnalyticsQuery` — controllers resolve once with `resolveAnalyticsQuery` / `parseAnalyticsSearch`; no other
  server module imports a DuckDB query. Write batchers: a flush drains and the recovery policy owns a failed batch;
  `settle()` joins an in-flight flush without draining — always await it before closing DuckDB; past 10 000 buffered
  events, incoming events are dropped and counted.

## Configuration, install gate, content

- Source of truth: the `setting` table, one JSON row per section; the Section schemas and defaults live in
  `@kobato/api/floor/settings/sections`; a new section is one shared module plus one registry line, and one that needs
  server behaviour — an admin projector, write checks, a stored merge, a write schema — declares it as one row of the
  server's Section behaviour table (`domains/settings/sections/behaviours.ts`). The shared registry row also names the
  admin wire shape — `adminSchema`, where the admin projection differs from the stored shape — and
  `adminSchemaOf(section)` is the one lookup the contract's save union and `projectSectionForAdmin` both validate
  through. SSR reads through `requireSettingsSection('<key>')`; the UI reads per section, never the whole bundle. Admin
  saves are per-card Section patches: the server strict-checks keys, deep-merges, validates against the registry schema,
  and writes only that row. A secret is one `SECRET_FIELDS` row naming a key of the shared `SECRET_MASK_KEYS`
  vocabulary: redaction, decryption on load, and the masks derive from the rows, and the server never re-lists a mask
  key.
- `honoInstallGateMiddleware(policy?)` gates on "has an admin": `/ready` and the `installGateExempt` procedures always
  pass; with a policy (the kobato app names its exempt document paths and the redirect target) every other path 303s
  while uninstalled; without one only `/rpc/*` is gated (503) and document paths are left to whoever mounts them. A
  verified setup session is bound to the LIVE token — the session stores a SHA-256 fingerprint of the verified token and
  `install`/`restore` require flag AND fingerprint of the current token, so a re-minted token answers `tokenExpired`.
- `post` → `/posts/:slug`, `page` → `/:slug`; both render the saved `bodyHtml` (NULL falls back to an on-the-fly
  projection). `visible=false` posts stay in archives, tags, search, the sitemap, and feeds; only home and random
  widgets exclude them. The draft gate — public-invisible when `status=draft` OR `publishedRevisionId=null` — is applied
  through `domains/content/schemas/live-gate.ts` (`isLive`) and `@kobato/db/sqlite/operations/content/entity-meta`
  (`liveEntityWhere`), never hand-assembled. The save pipeline (`domains/content/lifecycle.ts`) computes the body
  projections best-effort (warn + NULL on failure). Slugs are derived and resolved in `infra/slug/` — derivation
  romanises through pinyin and slugifies in strict mode, so a derived slug is always `SLUG_PATTERN`-shaped or empty —
  and the same `deriveSlug` is injected as the document model's `toSlug` wherever heading ids persist (the
  `lexical-projection` render options and `collectLexicalHeadings`), so saved heading anchors and TOC slugs are derived
  slugs too; fence and in-transaction reservation live in the db operations and a raced UNIQUE violation maps to 409.
  Image bytes live in the active storage backend — writes `activeBackend()`, reads and deletes `backendFor(driver)`,
  fleet scans `allBackends()`; never import a backend directly. Every state-mutating admin operation and auth lifecycle
  event records an audit entry after it succeeds (read-only never), named kebab-case present-tense `<entity>_<verb>`.
