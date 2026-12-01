# ADR-0009: Headless as a delivery form — one contract, one kit, the front-ends above them

- Status: accepted and **implemented** — the split landed 2026-11-26, the package topology 2026-11-27, 2026-11-29, and
  2026-12-01. One step remains, sayaka's exit (§19), which waits for its repository. See "Implementation notes" for
  where the tree refined the Decision.
- Amended 2026-12-01 ([ADR-0012](0012-node-runtime-tarball-distribution.md)): the two deliverables ship as two
  Node-runtime tarballs with install scripts instead of two SEA binaries; every "SEA binary" below reads as "release
  tarball", and the `useVfs` seams named here no longer exist.
- Date: 2026-11-22. Consolidated 2026-11-23 with the first-party-JSON and canonical-transport records; rewritten
  2026-11-25 for the `kobato`/`sayaka` split; consolidated again 2026-12-01 with the three package-topology records that
  amended it in turn — front-end packages by what they may import (2026-11-27), five roots by who may import them
  (2026-11-29), and sayaka's independence and package cohesion (2026-12-01). Those files are removed; the numbers
  0011–0013 are free for reuse.
- Related: [ADR-0001](0001-request-and-process-state.md) (`RequestContext` keeps two projections in `kobato` — the Hono
  variable and the oRPC `HandlerContext`; sayaka derives its own per-request context),
  [ADR-0004](0004-dual-track-device-environment-analytics.md) (the analytics event id both page views share),
  [ADR-0007](0007-observability.md) (the route spans sayaka does not carry), and the consumer guide
  ([../manual/Headless.md](../manual/Headless.md)).

## Context

Two questions were asked in sequence, and every answer to the second had to keep the first true.

**Headless as a delivery form.** Kobato shipped as one process and one SEA binary: the public site was server-rendered
by React Router inside the Hono app, which carried the admin, editor, and auth screens, the oRPC APIs, the resources,
and analytics. The goal is that the backend and the public frontend are two independently deployed deliverables sharing
one wire — the backend never executes frontend code, business logic is not duplicated, and no second wire surface
exists. The seams existed (`@kobato/api` owned the wire schemas, `@kobato/server` implemented through the `implement*`
bases), but no frontend had ever lived on the contract alone:

- The first-party frontend called the router **in process** (`createSsrCaller`), so every perimeter rule had a second,
  faster path to stay consistent with.
- The public origin's resources — feeds, sitemap, images, media — were served by the backend, so a frontend standing at
  the public origin only worked behind a reverse-proxy table.
- The backend carried the frontend framework: sixteen server source files imported `react-router`, procedures signalled
  a redirect by throwing a `Response`, a domain service threw `redirect('/admin/…')`, and the Hono perimeter decided
  document behavior.
- The public site's interactions — likes, friend apply, notifications, newsletter, in-place comment moderation — sat on
  `account`/`admin` surface, which no external consumer may depend on.
- Sessions knew one origin: sign-in, the authentication emails, and passkeys all assumed the workspace and the public
  site share one.

Three questions were settled on the way and are restated for completeness: where first-party application JSON lives
(§3), how a declared contract binds to its implementation (§4), and whether the pre-grouping `/rpc/*` alias adapter
stays (§5 — it does not).

**The package graph.** The split left the product as packages sorted by _consumer_ and by _kind_, and three rounds of
measurement found the same symptom in a new place each time:

- A "cross-surface kit" sorted by consumer is not cross-surface: of 2,601 lines, sayaka imported 17 modules and the
  workspace 21, told apart by a judgment call; a shared hook read the consumer's root loader
  (`useRouteLoaderData('root')`), so its interface included a root-loader shape only its consumer knew; both roots
  rendered the same document `Layout`.
- A package whose only importer is the app that serves it is that app: `@kobato/ui` (12,337 source lines) had the
  workspace (934 import lines in 252 files) and three stylesheet lines from the Inkling demo; a workspace package with
  one consumer (44,049 lines) was likewise the app that served it.
- A dependency floor whose modules share no theme is a grab-bag: `@kobato/base` held 36 files in eight directories, and
  one concept sat in three packages — the settings vocabulary in `@kobato/api/floor`, its readers in
  `@kobato/base/settings`, the server's half in `@kobato/server/floor` — with `lexical`, `i18n`, and `catalog` split the
  same way along a vocabulary-versus-behaviour line each round redrew.
- The contract called itself React-free with one exception (`src/browser/`); the server knew the workspace
  (`http/kobato-app.ts`, `http/spa-shell.ts`, three `/admin/*` path tables); `@kobato/db` reached outside persistence
  twice; and the backend reached the stored body's model through `@kobato/inkling/headless*` — a package that also holds
  an editor — although the model is real: a static closure of 206 files and 12,263 lines.
- The public surface was spread over three roots, none of them marked; the layer in front of the backend lived inside an
  app configured through `SAYAKA_*` environment variables. Of sayaka's 196 import lines into kobato packages, 2 reached
  the sdk that was supposed to be its surface.

The product fact that settles the graph: **sayaka becomes its own project.** From its next version it lives in another
repository, so the only kobato code it can reach is what kobato publishes.

## Decision

### 1. Two deliverables: `kobato` and `sayaka`

Kobato ships as two deliverables (two SEA binaries when this was written; two Node-runtime release tarballs since
[ADR-0012](0012-node-runtime-tarball-distribution.md)), built from two apps and released together under one version.

**`kobato`** (`apps/kobato`) is the backend: the `/rpc/*` oRPC transport on the Hono perimeter, the operational probes,
and — served by that same Hono app — the admin, editor, and auth screens as a React Router **SPA** (`ssr: false`: a
static client build with a root-only shell). Beyond `/rpc/*` and the workspace it serves nothing: no feed, image, media,
or font URL. The workspace is same-origin with its API by construction, so the session cookie, the CSRF pair, and the
WebAuthn relying party stay exactly as they are.

**`sayaka`** (`apps/sayaka`) is the public site: a React Router **SSR** application that renders every public document
and serves every resource the public origin has by calling `kobato` over the public contract. It is the only listener a
browser needs to reach (§9). It stays server-rendered on purpose — SEO meta and `<html lang>`, document-level ETag/304,
streamed comment threads, and the per-request CSP nonce all depend on it.

Neither imports the other. sayaka's only dependency on `kobato` is `@kobato/sdk` and, through it, `@kobato/api`;
`kobato` never imports sayaka. **Front and back talk in oRPC only**: everything sayaka renders or serves it gets by
calling a procedure. The one thing it passes through is what was never its data to begin with — the browser's own
procedure calls and the workspace (§9). **Headless is this delivery form**: the public frontend is deployed apart from
the backend and reaches it only through the public contract.

### 2. The public contract is `publicContract` — the stable surface, and it includes the public site's interactions

The externally stable surface is the `public` group root of `apiContract` (`@kobato/api/public-contract`), pinned
key-by-key by
[apps/kobato/tests/arch/public-api-contract.test.ts](../../apps/kobato/tests/arch/public-api-contract.test.ts). It grows
in three ways:

- **Four domains are promoted out of `account`: `likes`, `friends`, `notifications`, `newsletter`.** Tree keys are
  transport URLs, so they answer at `/rpc/public/*`; the deployed callers are the two deliverables, which release
  together. `public` is a stability boundary, not a guard: each procedure keeps the one it has — `likes.*`,
  `friends.apply`, and `newsletter.*` stay anonymous procedures behind the CSRF guard with their own rate limits, and
  `notifications.*` stays on the viewer session.
- **The signed-in viewer's own-comment writes join the public `comments` domain.** `updateOwn`, `requestDeleteOwn`, and
  `cancelDeleteOwn` are a second comment-modification surface of the same interface. The "my comments" listing reads
  serve a workspace page and stay under `account`.
- **The resource procedures of §8 join it.** A frontend standing at a public origin has to serve feeds, the sitemap,
  images, and media there, so producing them is part of the contract, not a backend convenience.

Everything else stays **workspace surface**, free to churn with any release: the whole `admin` subtree and the rest of
`account` — `self`, `passkey`, the `auth` ceremony, `setup`, and the "my comments" reads. `createKobatoPublicClient`
exposes nothing else at the type level.

sayaka is a **first-party consumer**. It builds on the stable surface and, for signed-in workspace affordances rendered
inside the public page — approving, editing, and deleting a comment in place; composing and recalling a notification —
reaches a frozen set of `admin` procedures: `admin.comments.{approve,edit,delete}`,
`admin.notifications.{sendDirect,sendBroadcast,recall}`, and `admin.users.list`. That set carries no external guarantee
and cannot grow without a deliberate edit to its pin (`apps/sayaka/tests/arch/frozen-admin-set.test.ts`).

Compatibility rides the repository version. Every workspace package carries the backend's version (`pnpm version:sync`),
both binaries are built from one commit, additive changes to public procedures are ordinary minor hygiene, and a
breaking change to the public contract requires a Kobato major. There is no runtime version or capability negotiation:
static typing through the contract tree replaces it for every supported consumer. Publishing is §12's — two public
packages, and a publishing format that is a separate decision.

### 3. First-party application JSON is a contract procedure — and there is no in-process exception

Any first-party application JSON command or query is declared in `@kobato/api` (wire schemas in `src/contracts/`,
procedure metadata in `src/rpc/<group>/`), implemented in `@kobato/server` through the matching
`implement{Public,Authed,Author,Admin}` base, and registered in `apiRouter`, whatever the caller: every loader and
resource route of sayaka and every browser call of the admin SPA go through a procedure, never through a direct call
into a domain operation service. Route-local machinery — role guards, install gates, CSRF validation, wire-to-route
adaptation — is orchestration on top of the contract, not a bypass. Internal callers (jobs, sibling domains through the
injected seams) keep calling services directly.

**Every caller reaches it over HTTP.** sayaka's loaders and resource routes call procedures through the **server
assembly** of `@kobato/api/client` (`createKobatoServerClient`): request-scoped and ambient-free, created from the
inbound document request, forwarding the headers `kobato`'s perimeter needs (`Cookie`, `User-Agent`, `Accept-Language`,
the visitor's address). Conditional requests travel as procedure input (`ifNoneMatch`); `Set-Cookie` on the RPC response
is relayed onto sayaka's response — cookies travel as real headers on both hops, never inside the JSON payload; the
wire-to-route adaptation (the signal union to a thrown 301/302/304, `ORPCError('NOT_FOUND')` to `notFound()`) is
sayaka's code. The browser signs out through `account.auth.logout`, the same way.

Operational endpoints that happen to answer JSON — `/health` and `/ready` — are not application API surface and set no
precedent for JSON business operations on Hono. Retired routes stay retired: the migrated `upload-restore/decrypt`-era
paths and the other `RETIRED_JSON_ROUTES` fail
[apps/kobato/tests/arch/api-resource-surface.test.ts](../../apps/kobato/tests/arch/api-resource-surface.test.ts)
wherever they reappear.

### 4. `defineProcedure` is the only production declaration; implementations are checked at compile time

`defineProcedure({ method, path })` in `@kobato/api/rpc/define-procedure.ts` is the single `oc.route` call site in
`src/rpc/`. It returns the untouched oRPC contract procedure, but its `~orpc.route` TYPE keeps the declared method/path
literals — the type parameters are `const`, so a factory building paths from a generic base must type that base as
`` `/${TBase}` `` — and its `~orpc.meta` carries the declared metadata (`publicRead`, `csrfExempt`, `installGateExempt`,
`telemetryExempt`, `requestTimeoutMs`, `requestBodyLimit`). Schemas chain on from `src/contracts/` by reference.

`@kobato/server/http/contract-implementation.ts` derives `ContractImplementation<typeof contract>` — every contract key,
each leaf a `Procedure` over the same input/output schemas carrying the contract's exact route brand — and types each
`implement*` factory as a `ContractImplementer` whose leaf `.handler()` result carries the brand through `.use()` and
whose `.router()` accepts only that shape. The loop closes with
`apiRouter = { … } satisfies ContractImplementation<typeof apiContract>`: method/path drift, schema drift, and missing
or extra keys are compile errors. An unbranded contract leaf makes `ContractImplementation` demand the unsatisfiable
`UnbrandedContractRoute` brand, so a new endpoint cannot slip back to a bare `oc.route` declaration. The full-tree
parity test
([packages/server/tests/unit/server/http/api-contract.test.ts](../../packages/server/tests/unit/server/http/api-contract.test.ts))
stays as the runtime net.

### 5. Native oRPC over canonical-only `/rpc/*` URLs — no OpenAPI, no legacy aliases

The transport is oRPC's `RPCHandler` (HTTP) and `RPCLink` (clients); the brand is a type-level overlay on the unmodified
oRPC runtime with no new dependency. There is no `OpenAPIHandler`, no runtime route builder, and no REST surface mounted
from the `oc.route` metadata — the metadata is a compatibility record, not a served API.

Two URL surfaces, never conflated: the `oc.route` `method`/`path` metadata — the REST-style wire compatibility record
whose values must never drift from deployed URLs — and the `/rpc/*` transport URLs, derived from the ROUTER TREE KEYS
(`apiContract.public.content.home` answers at `/rpc/public/content/home`). Tree keys therefore ARE transport URLs:
regrouping the tree moves them. The grouped `/rpc/{public,account,admin}/*` paths are canonical and the ONLY transport;
the pre-grouping alias adapter is deleted, and already-deployed old clients break — accepted: the alias carried no
stability promise, and keeping the rewrite would hold the perimeter's dual-spelling complexity (CSRF exemption, tracing,
guards) forever.

### 6. One contract, three callers, all over HTTP — and how a frontend feature that depends on the backend is handled

- The browser calls `/rpc/*` same-origin through the sdk's browser singleton (`@kobato/sdk/browser/client`) — the admin
  SPA and sayaka's hydrated client alike. On the public origin sayaka forwards that request to `kobato` (§9): one oRPC
  call, which sayaka neither interprets nor re-issues.
- sayaka's server calls `/rpc/*` through the server assembly of §3.
- An external frontend calls `/rpc/*` from its server through `createKobatoPublicClient` — the headless public seam of
  `@kobato/api/client/create-client`, the same transport factory as `createKobatoClient` narrowed to `publicContract`,
  so no `account`/`admin` surface is reachable from the returned client. No consumer assembles an oRPC link by hand.

**A frontend may depend on backend data as strongly as it needs to, through the wire; it does not depend on the backend
process at all** — no in-process call, no shared process state, no assumption that `kobato`'s perimeter has already run
for the document request. Every dependency found in the first-party frontend is one of three kinds:

- **Something that is the frontend's own moves into sayaka**: document response headers, the CSP builder, the
  wire-to-route unwrapping, trailing-slash and page-level WordPress-decoy handling, the route warmup.
- **A backend fact the document renders enters the wire**: the RUM bootstrap, the settings-bundle fallbacks, the install
  state.
- **Everything else is a procedure sayaka calls** — rendering work and bytes alike (§8). sayaka owns only the HTTP shape
  of what it relays.

One consequence is not optional: when the first backend contact is an RPC call, `kobato` mints the anonymous CSRF token
on that public read and returns it on `responseHeaders`; sayaka relays the cookie.

### 7. Public semantics are preserved; anonymous-read eligibility is declared in `@kobato/api` and derived by the server

The public contract keeps its semantics: the Live gate (draft, scheduled, unpublished, and soft-deleted content
invisible), `visible` orthogonality, ETag fingerprinting with `not-modified`/`redirect` signal unions, a page view
recorded for a served document, comment-token cookies, and the stateless `__csrf` double-submit — which guards every
`/rpc/*` call except the anonymous public-read procedures. The resource procedures of §8 are anonymous reads too. The
comment-token reads, every mutation, and every viewer-session procedure keep the full guard, as does the whole
`account`/`admin` surface: an external frontend reads bare while interactive flows remain same-origin cookie + CSRF.

Eligibility for that exemption is declared where the procedure is declared:
`defineProcedure(route, { publicRead: true })` writes `publicRead: true` onto the procedure's `~orpc.meta`, never the
route compatibility record. The server holds no path table: it walks `publicContract`, and only for leaves whose meta
carries `publicRead === true` converts the tree key into the canonical path — the same keys the transport routes on, so
the exemption cannot disagree with the served URL. It never derives eligibility from the route metadata, never from the
HTTP method (the transport POSTs reads too), and never scans `account`/`admin`. Opting a procedure in is a deliberate,
security-sensitive API-side change, made loud by freezing the set in tests on both sides independently of the production
derivation: `packages/api/tests/unit/public-read-meta.test.ts` freezes the exact marked key set (twenty-six leaves), and
the server's `public-read-rpc-path.test.ts` freezes the same paths and proves the derived set equals them exactly. A
separate frozen `csrfExempt` set covers only the anonymous device beacon, the backup download, the two author music
media GETs, and the two inbound protocols; it never implies anonymous access and never replaces a role guard.

The wire's one framework-shaped vocabulary is structural, not coupled: listing DTOs carry `seo: SeoMetaDescriptor[]` —
the contract's own document-head descriptors, a subset of React Router's meta descriptors. Consumers not on React Router
map them; neutralizing the SEO projection is neither required nor planned.

### 8. sayaka serves the public origin; `kobato` serves the contract

Every public URL reaches sayaka. Each one it serves itself is implemented by an oRPC call; the two path families it
forwards belong to `kobato` (§9). A document-like resource — a feed, the sitemap, an image — is a pair: a `public`
procedure that produces the body and its ETag and answers the same signal union as the content reads (`ok`,
`not-modified`, `redirect`), and a sayaka **resource route** — a route whose loader returns the `Response` — that relays
it. Rendering stays in `kobato`; sayaka owns the HTTP header profile of what it relays.

| Public URL                                                                    | sayaka serves it through            |
| ----------------------------------------------------------------------------- | ----------------------------------- |
| `/feed`, `/feed/atom`, `/cats/:slug/feed(+/atom)`, `/tags/:slug/feed(+/atom)` | a feed procedure                    |
| `/sitemap.xml`                                                                | a sitemap procedure                 |
| `/robots.txt`, `/manifest.webmanifest`                                        | the settings bundle (a public read) |
| `/images/og/:slug.png`, `/images/og/cats/:slug.png`                           | Open Graph image procedures         |
| `/images/calendar/(dark/):year/:time.png`, `/images/avatar/:hash.png`         | calendar and avatar procedures      |
| the branding assets — `/favicon.*`, `/logo*.svg`, `/apple-touch-icon.png`, …  | branding procedures                 |
| `/storage/*`, `/fonts/embedded/*`                                             | streaming media and font procedures |
| `POST /webmention`                                                            | the Webmention receive procedure    |
| `POST /api/rum/intake/*`                                                      | the RUM intake procedure            |
| `GET /tags` → `/`, `GET /search?q=` → `/search/:keyword` (301)                | no backend call                     |

Nothing is excluded by kind or size, and no resource stays a Hono resource in `kobato` because a first-party payload is
multipart, binary, or streamed. Media and fonts stream through a procedure: the request carries the range and the
validators, the answer is the byte stream with its status and headers (the transport is in the Implementation notes).
`POST /webmention` is answered by sayaka, which hands the form to a receive procedure. **The RUM intake is the one
foreign protocol sayaka speaks**: it answers the OpenObserve SDK's `POST /api/rum/intake/*` with the shape the SDK
expects and passes the raw track path, query, and body to the intake procedure, which keeps the rate limits, the token
injection, and the 202/502 semantics. Both protocols are perimeter handlers in the sdk (§15), not React Router routes,
so raw-body POSTs keep their limits and status semantics without the document pipeline.

What `kobato`'s Hono app keeps is the `/rpc` mount, `/health`, `/ready`, and the workspace. For the `/api` namespace
[apps/kobato/tests/arch/api-resource-surface.test.ts](../../apps/kobato/tests/arch/api-resource-surface.test.ts)
enforces registration: it scans production code for `/api/...` string literals and fails on anything unregistered. On
`kobato` that registry is empty.

### 9. Deployment topology

Kobato runs as two processes, and **sayaka is the only listener a browser needs to reach**. `siteIdentity.website` is
its origin, and it is configured with the full RPC URL of a `kobato` backend. `kobato` serves `/rpc/*`, the workspace,
and its probes, and can sit on a private address. Public URLs, feed URLs, image endpoints, and WordPress-compatibility
routes are preserved as they are.

sayaka does two things with what reaches it: **it serves every document and resource itself**, each by calling a
procedure (§8), and **it forwards exactly two path families to `kobato`, untouched** — nothing else ever reaches
`kobato` as a request:

- `/rpc/*` — already an oRPC call made by the browser. Forwarding keeps it one call.
- `/admin/*` and `/editor/*` — the workspace is `kobato`'s own surface: its SPA shell, its assets, sign-in, and
  sign-out.

**Why those two.** They are bound to the site origin, and neither can be relayed by sayaka as data. The session cookie
is `SameSite=Lax`; sign-in and sign-out are `/admin/signin`; the magic-link, password-reset, and invitation emails link
to `${siteIdentity.website}/admin/signin`; and the WebAuthn relying party is that same origin. The public site leans on
the shared session: its user menu links into the workspace, and notifications, own-comment writes, in-place moderation,
and draft preview read the viewer. Forwarding both families through sayaka keeps all of it on one origin, with nothing
outside the two binaries to deploy or configure.

**Cross-origin read-only deployment** — an external frontend, not sayaka. Its server calls `kobato` directly
(CORS-immune), so documents and every relayed resource work with no proxy at all. Browser-side interaction does not: it
stays same-origin by policy. The `security.cors` allowlist (`{ enabled, origins }`, exact origins) is the single switch
for letting another origin perform anonymous public reads from the browser; cross-origin credentialed calls are out of
scope, and nobody turns `security.csrf` off for this. Full interactive parity means a same-origin deployment.

**sayaka is a trusted proxy.** `kobato`'s rate limits, audit, and analytics key on the visitor's address. A call
sayaka's server makes, and a request sayaka forwards, reach `kobato` from sayaka's address unless the visitor's address
travels in a forwarded-address header and sayaka's host is in `security.trustedProxies`. The server assembly always
forwards it; trusting sayaka's host is part of deploying it.

### 10. Scope boundaries

- Draft preview (`?draft=true`, session-gated, per-entity author rules) rides `public.content.pages.bySlug({ draft })`
  behind the forwarded viewer session. sayaka renders it; any same-origin consumer holding a session can.
- Admin, editor, and authentication screens remain `kobato`'s own at `/admin/*` and `/editor/*`; an external frontend
  never reimplements them.
- The stability boundary is the wire, not the components. sayaka is an application, not a kit: nothing outside
  `@kobato/api` and `@kobato/sdk` is a compatibility surface.
- While sayaka lives in this repository it is the reference consumer — public behavior stays testable in one place
  however many external frontends exist. When it leaves (§19), the sdk's own suites, the stub backend, and the reference
  front take over what a second process used to prove.

### 11. `kobato` knows no frontend framework

`packages/server` imports no `react-router`. Procedure control flow is wire-shaped end to end (`http/loaders/*` return
the signal union; nothing throws a `Response` for a translator), no domain service throws a redirect (install state is a
wire value the workspace acts on), and the session container is `kobato`'s own, not React Router's `createSession`.

What `kobato` may know about a frontend splits in two. The workspace ships inside `kobato`, so its URL grammar —
`/admin/*`, `/editor/*`, the `account.auth` and `account.setup` redirect targets — is workspace-internal and stays;
those URLs are named by the workspace shell the app mounts (§14), never by the server package. The public site's
document behavior — trailing slashes, the page-level WordPress decoy, document CSP and HSTS — is sayaka's. Public URLs
the contract hands out (post links, feed scopes, image paths) are contract data and stay.

`RequestContext` ([ADR-0001](0001-request-and-process-state.md)) keeps two projections in `kobato`. sayaka derives its
own document-request facts from the inbound request and from what `content.bootstrap` returns. React itself stays in
`kobato` for email templates; the rule is about the router.

### 12. The package graph: seven packages, by who may import what

| Package    | Visibility    | Depends on               | Holds                                                                                                                                     |
| ---------- | ------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `api`      | public        | no kobato package        | the contract (`contracts`, `rpc`, `client`) and the wire vocabulary (`floor`) — the semantics the backend and the front-ends both execute |
| `sdk`      | public        | `api`                    | what an application standing in front of kobato needs: the perimeter, the browser assembly, the rendered-card runtime, the testing kit    |
| `document` | private       | `api`                    | the stored document model: React-free nodes, serialization, and projection readers                                                        |
| `db`       | private       | `api`, `document`        | persistence                                                                                                                               |
| `server`   | private       | `api`, `db`, `document`  | the API implementation and the boot sequence                                                                                              |
| `inkling`  | private       | `api`, `sdk`, `document` | the editor over the document model                                                                                                        |
| `fonts`    | private addon | —                        | the Rust font-slicing addon, reached only through `nativeRequire`                                                                         |

Beside them: `apps/kobato` (deployable; the backend entry and the workspace, the design system inside the app),
`apps/sayaka` (leaving; `@kobato/sdk` and, as its peer, `@kobato/api` only), `apps/inkling-demo` (the playground:
`inkling`, `sdk`, `document`, `api`), and `tools/` (§17). The graphs are pinned by
`apps/kobato/tests/arch/package-dag.test.ts` — every declared edge, every `src/` target, and the workspace graph acyclic
across every kind of dependency — and by `apps/kobato/tests/arch/public-packages-manifest.test.ts` for the two public
manifests.

**One placement rule** replaces every floor:

1. `api` — beside the vocabulary it belongs to — when the backend and the front-ends both execute it, or when it is a
   pure derivation over the wire's vocabulary: the sanitize policy, the CSP builder, display formatting, the SEO meta
   builder, the settings and stored-body readers, the thumbhash and slug codecs.
2. `sdk` — when only the front side needs it: React, the DOM, the perimeter.
3. `server` — when only the backend needs it (`db` when it is persistence).
4. The one application that needs it — UI above all.
5. The side that owns the build pipeline — for build-time identity and distribution contracts.

`@kobato/api` imports no kobato package and no framework, not even as a type: the wire's structural types are its own,
and its external specifiers are exactly an allow-list. `@kobato/sdk` imports `@kobato/api` alone. Neither ever imports
an app; `packages/server`, `packages/db`, and `packages/fonts` are mounted only by `apps/kobato`, its tests, and the
tools.

**The line between the two public packages is stability.** `@kobato/api` is the wire: it changes with a kobato major.
`@kobato/sdk` is the kit: it is versioned with kobato and carries no compatibility promise beyond the wire. The sdk
re-exports nothing — the repository has no barrels.

**The workspace consumes the sdk.** sayaka's departure would leave `@kobato/sdk` without an importer unless kobato's own
front-end is one; the workspace and the editor are, so the published kit is exercised by every `pnpm test` and
`pnpm run build`. `@kobato/server` and `@kobato/db` never import it.

**The public packages publish a truthful manifest.** Runtime imports sit under `dependencies`; the frameworks that must
stay one copy in the consumer (`@orpc/*`, `hono`, `react`, `react-dom`, `@tanstack/react-query`) sit under
`peerDependencies`; `files` is `["src"]` — the `./tests/*` export entries are workspace-only. A compile-time global
(`__APP_*__`) is not something a published package may read: app identity is the build pipeline's contract with each app
and with the backend bundle, so it lives in `@kobato/server/infra` and in each app.

### 13. The workspace is `apps/kobato`, and the design system is the workspace

`apps/kobato` (package `kobato`) is the workspace and the backend in one app: a React Router 8 **SPA** project —
`react-router.config.ts`, `vite.config.ts`, `src/root.tsx`, `src/routes.ts`, `src/routes/`, `src/ui/`, `src/lib/`,
`src/document/`, `src/seo/`, `src/styles/` — beside the backend entry (`src/server.ts`, which calls `startKobato`, and
`src/server/`). A package that is not deployed on its own and whose only importer is the app that serves it is that app.

- **The client tree stays browser-safe.** The SPA imports no `@kobato/server` and no `@kobato/db` module;
  `src/server.ts` and `src/server/*` are the package's only server-side modules.
- **Two Vite projects, two outputs.** The workspace builds `build/workspace/client` (the static tree under the `/admin/`
  base) and its prerender-only `build/workspace/server`; the backend bundle is `build/server/index.js`
  (`vite.backend.config.ts`, which is also the backend's dev host). Neither build writes into the other's directory.
- **The build output is found beside the bundle.** `clientAssetsRoot()` resolves `build/workspace/client` relative to
  `import.meta.url`, never through the working directory and never through a package name. The SEA asset collection
  reads the same directory from the repository root.
- **Three dev commands.** `pnpm dev` is the backend (4320), `pnpm dev:admin` the workspace (4321, proxying `/rpc`,
  `/health`, `/ready` to the backend), `pnpm dev:public` sayaka (4322). React Router's typegen types a route outside the
  app directory as `unknown`, so each React Router app is its own project and the single dev server that once served
  both the workspace and the Hono app ends.

The design system — tokens, primitives, the document shell, the comment surface, the wire features the workspace renders
that call a procedure, the cross-domain reuse modules — is the workspace's own: `apps/kobato/src/ui/design/`. It is
composed with its only consumer, and its Tailwind compile is the workspace's single compile; a package-owned compile has
no meaning inside the package's only consumer. Sayaka owns its entire public UI in `apps/sayaka/src/ui` — its own fork,
free to diverge. The only front-end code the two share is the sdk's (§15). Root route data reaches shared modules only
as document facts through each front-end's own document shell — no shared hook calls `useRouteLoaderData`; each app maps
its bootstrap to `DocumentFacts`.

### 14. `@kobato/server` owns the boot sequence and knows no workspace

`startKobato(options)` in `bootstrap/` is the server's composition root — the one module that knows every layer, which
nothing inside the package imports — and owns the order and the run-once state: migrations and secrets, settings
hydration, observability provisioning and retention, the job registry and the schedulers, the setup token, the process
pool, and the HMR-once guards. Its `listener` is `{ mode: 'bind' }` (the configured host and port) or
`{ mode: 'host', server }` (the HTTP server a host already runs — the Vite dev server, read from the app-side
`globalThis` slot); the package registers the listening server with the lifecycle itself and wraps the app's fetch
handler with the leaked-response handler before anything binds it. `listenHono` (`infra/http/listener.ts`) is the
package's single `@hono/node-server` `serve()` site, so a restart binds exactly the options a cold boot does.

The API app is `createKobatoApp({ mount?, installGate?, cookieExemptPrefixes? })` — the middleware pipeline over the RPC
router, with the install gate expressed per procedure through the contract's `installGateExempt` metadata. It names no
front-end URL and no front-end asset. The workspace shell is the app's: `apps/kobato/src/server/workspace/` mounts the
statics, the nonce-CSP SPA shell, the path-level install gate, the decoy, and the 404 through `startKobato`'s `mount`,
and `apps/kobato/src/server.ts` wires the two — the listener, the `mount`, the workspace install-gate policy, and its
cookie-exempt asset prefix. No wire changes: the same 303s, the same cookie minting, the same headers.

### 15. `@kobato/sdk` is the kit

What an application standing in front of kobato needs, in one package on the `api` ← `sdk` step:

- **The perimeter.** `createKobatoHono(options)` returns the four middlewares — the scheme fix, the forwarding of
  `/rpc`, `/admin`, and `/editor` to kobato (streamed bodies, hop-by-hop headers stripped both ways, spoofable proxy
  headers dropped and re-derived, the bounded upstream fetch, 502 and 504), the two inbound protocol relays (RUM intake,
  Webmention receive) — plus the trusted-proxy visitor address. **The package takes its facts as options and never reads
  an environment variable**: kobato's origin and RPC URL, the request timeout, the trusted proxies, a logger. Sayaka
  maps `SAYAKA_*` into those options and composes the middlewares in `configurePerimeter`; what stays in sayaka is its
  own: the document pipeline (request context, cookie relay, CSP and document headers, resource unwrapping), its URL
  policy, the vendored Hono glue, lifecycle, logging, configuration, and the SEA seams. Extracting all of sayaka's
  server tree was rejected: the document pipeline is sayaka's framework glue; only the kobato-facing pieces are
  everyone's.
- **The browser assembly** (`@kobato/sdk/browser/*`): the browser client, the TanStack Query binding, the `QueryClient`
  factory, and the contract's data hooks (`use-notifications`). It is the one React-bound part of the kit, and nothing
  else under `src/` imports it. **A browser hook imports the contract, the client, and TanStack Query — never a UI
  package, never message copy, never a consumer's route data.** `toast-api-error` (sonner, message ids) fails it and
  stays out. The contract is React-free end to end; a procedure-calling hook is not a design module just because it is
  shared.
- **The rendered cards** (`@kobato/sdk/cards/*`, `@kobato/sdk/context/InklingHostContext`,
  `@kobato/sdk/styles/cards.css`): the music-player runtime and the host context it reads. The backend projects
  `.aplayer[data-*]` mount points into `body_html`; a front-end that wants working players hydrates them with this
  runtime, so it is public surface. The editor imports the card and the context from here and provides the context from
  its own host bridge; the sdk never imports the editor. The paused skeleton of `MusicPlayerCard` stays structurally
  identical to the headless `musicPlayerFallbackHtml`.
- **The testing kit** (`@kobato/sdk/testing/*`): the stub kobato backend (stubbed procedures behind a real oRPC
  `RPCHandler`, ridden by the real `createKobatoServerClient` transport over a stubbed `globalThis.fetch`) and the
  front-end fixtures, so a front-end's tests run without a backend and track the contract.

### 16. The document model is `@kobato/document`; the editor stands on it

The stored body's model leaves the editor: `packages/document` holds every module in the static closure behind
`@kobato/inkling/headless` — the node classes, the HTML and Markdown planes, the transformers, and the projection
readers. It is React-free by construction and by declaration. `@kobato/inkling` depends on it and keeps the editor —
components, plugins, hooks, the host cards. `@kobato/server` and `@kobato/db` import `@kobato/document` and never the
editor.

The model was a seam before it was a package: two consumers with different needs (the backend's projections, the
editor's round trip) and a React-free runtime closure. Making it a package turns those walks into dependency
declarations. The stored body's wire schemas are the contract floor's (`@kobato/api/floor/lexical`): the contract
validates with them, the editor and the server conform to them, and none of the three depends on another for it —
without that, the sdk direction closes a cycle (`inkling → sdk → api → inkling`).

Comments follow the same principle one level up. A comment body is a Markdown string on the wire; the server renders the
HTML. Each front-end composes it with its own Markdown editor — the workspace's in its design system, sayaka's in its
fork — so a comment editor holds no Lexical runtime and nothing has to be carved out of the editor's closure to keep a
comment composer lean. The composer-sits-beside-the-model principle of the earlier rounds is met by the contract: the
model is `commentBodySchema`.

### 17. `tools/` is split by what each package is for

- `tools/test` is everything an in-process test needs — fixtures and doubles, the Vitest project table, `repo-root` —
  and imports no product package and declares none, so every product package may depend on it for its tests without
  forming a workspace cycle.
- `tools/pack` holds the SEA pipeline, the build-time Vite plugins, and the release scripts, plus two internal layers:
  `src/instance/` — everything that runs out of process (the live-instance driver, the process primitives, the
  Playwright journey support with the package-root `playwright.config.ts`) — and `src/trace/` (the OpenObserve DEV
  container tooling). Between the tooling packages the direction is `pack` → `test`, never the reverse, and the
  workspace dependency graph has no cycle of any kind: the dev-only cycle a first cut produced (a settings leaf
  dev-depending on `@kobato/test` while `tools/test` dev-depended on the leaf) is dissolved and pinned acyclic.
- `tools/pack/src/vite/front-end-config.ts` is the one front-end config factory both React Router configs call — the
  shared plugin list with the application's own around it, the `__APP_*__` defines, the chunk-size limits, the tsconfig
  path resolution, Vite's dev `server.warmup.clientFiles`, and the port — not two copies of the plugin list. The
  route-warmup plugin is build tooling and lives in pack too (`tools/pack/src/vite/route-warmup.ts`), taking the app's
  facts as options — the tiers, the chunk sentinel, the excluded chunk patterns, the idle-script entry, and the
  client-manifest reader, because pack may import no app: the plugin knows no manifest format, the app hands in an index
  built over the same reader its server uses at request time, and one reader means no drift to pin. Route warmup is a
  public-site device (anonymous visitors, an empty cache, a first navigation); the workspace, which is cache-cold once
  per session, mounts none.
- Product `src/` never imports a tools package. Scripts anchor their output on the repository root, so reports and
  typegen stop landing under `tools/` when a script runs from a package directory.

### 18. Icons are SVG files, and the demo is a React Router SPA

No icon is defined in code. An icon is an `.svg` file imported as a component through `vite-plugin-svgr`'s `?react`
suffix — the mechanism the repository already uses; a path table in a `.tsx` module against a plain `.svg` file the
toolchain types, HMRs, and lets a design tool own. The brand marks are `.svg` files under the design system's `icons/`
(assembled into `SOCIAL_NETWORK_ICONS`), and the analytics metric brands are `.svg` files beside their consumers. An
icon is decorative by default; a labelled one passes its own `aria-label`.

`apps/inkling-demo` is a React Router 8 **SPA** project like the workspace, so its build output is `build/client`, as
for every app, instead of Vite's default `dist` — a third build layout for one app was rejected.

### 19. sayaka's exit

When sayaka moves, the repository drops `apps/sayaka`, its Vitest projects, its SEA entry and bundle row, the sayaka
legs of the pack scripts and `sea.yml`, and `dev:public`. The live-instance suites stop booting a pair:
`tools/pack/src/instance/reference-front.ts` composes a minimal Hono front from `createKobatoHono` alone — the one
driver module that imports the sdk — and `pnpm run sdk:smoke` proves the perimeter against kobato through the sdk: the
forwarded `/rpc`, the forwarded workspace shell, both relays, 502 and 504. The public site's browser journeys go with
sayaka, and so does its route-warmup plugin — from pack into sayaka's repository, where the reader it takes as an option
becomes a direct import. `docs/manual/Headless.md` becomes the sdk's guide, and the two card-zone lint hints that name
sayaka's public entry repoint at the workspace's.

## What the types guarantee — and what they do not

- **Compile-time, zero runtime cost**: method/path/schema/key conformance of every implemented router to the contract
  tree, fail-closed on unbranded leaves, generic revision factories pinned to their exact base paths, and the literal
  `publicRead` meta type on marked procedures.
- **Still runtime-pinned, deliberately**: the two concentrated type assertions — the brand assertion in
  `defineProcedure` (its single `as`) and the implementer assertion in `contractImplementer` — are pinned by the
  identity tests: `packages/api/tests/unit/define-procedure.test.ts` is the tripwire for the factory's `as`, and the
  full-tree parity test for the implementer assertion. Types do not execute the server: procedure matching, the CSRF
  exemption, and the guards are pinned by the real-HTTP mount suites
  (`packages/server/tests/it/server/http/rpc-canonical-paths.test.ts`, `bootstrap-cold-hydration.test.ts`).
- **oRPC-internal coupling**: `contractImplementer` builds on `implementerInternal` and oRPC's internal def types; an
  oRPC upgrade can invalidate those assumptions. The same runtime tests are the tripwire — the trade is accepted because
  the alternative (a runtime route registry) gives up compile-time checking entirely for a dependency surface of the
  same size.

## Rejected alternatives

Headless and the split:

- **One binary embedding sayaka's server build.** Keeps the in-process mount `createSsrCaller` grew in: the frontend is
  never forced onto the contract, and "an external frontend can do everything sayaka does" stays unproven.
- **The public site as a SPA.** Loses SEO meta, document-level ETag/304, streamed comment threads, and the per-request
  CSP nonce.
- **The admin as a separate server-rendered app.** Nothing it renders needs server rendering, and a second origin would
  move session, CSRF, and WebAuthn semantics across it.
- **Keeping an in-process caller for first-party frontends.** One contract with two policy sets is two contracts waiting
  to diverge: an in-process path skips the perimeter every HTTP caller pays.
- **Forwarding no request at all.** The browser's procedure calls and the workspace are bound to the site origin;
  without forwarding them, sayaka would grow a sign-in flow of its own, or `kobato` would need a public hostname with a
  deployer's proxy in front of both.
- **Keeping media, fonts, the Webmention endpoint, or the RUM relay as `kobato` resources.** They would be the one place
  a public URL is not an oRPC call.
- **sayaka on the stable surface alone, dropping in-place moderation** — a signed-in admin loses approving, editing, and
  deleting a comment where it appears — and **promoting the moderation procedures into the stable surface** —
  back-office writes are not a public-site wire. The frozen first-party set keeps the affordance without giving it a
  guarantee.
- **Leaving feeds, sitemap, and images on `kobato` behind the proxy table**, or **generating them in sayaka from
  structured data.** A proxy rule per resource is the operational burden this removes; generating them duplicates the
  backend rendering this boundary exists to prevent.
- **A parallel versioned REST content API, an `OpenAPIHandler`, REST generated from the `oc.route` metadata, a parallel
  Hono JSON API, or domain services called directly from frontend routes.** A second wire face kept eternally in
  agreement with the contract tree, which is already the single source for every caller.
- **An SSR-only schema family** (loader-output types declared separately from the wire). Two declarations of one
  procedure drift.
- **A runtime route registry or builder**, and **enforcing `defineProcedure` by lint alone.** Both move the truth from
  compile time to runtime or catch only the declaration site; the fail-closed mapped type catches declaration and
  implementation drift at the same cost.
- **Keeping the legacy alias adapter indefinitely** — a permanent dual-URL surface every perimeter rule reasons about —
  and **keeping the hand-listed server-side exemption table** — a second registry of procedure identity that goes stale
  on rename and silently 403s a new public read. Deriving the set from the declared marker keeps one source of truth;
  the deliberate-opt-in property is preserved by freezing the marked keys in tests on both sides.
- **A configurable forwarding table or route manifest.** The two path families are fixed by this boundary, not a list a
  deployer maintains.
- **Runtime version and capability negotiation.** Repo-wide version sync and static typing cover every supported
  consumer.
- **A revision-bound, one-time-code preview exchange.** Complexity that serves no current consumer.

The package graph:

- **A kit sorted by consumer ("what both surfaces need"), renamed or merged.** Every new shared module restarts the
  judgment call, and workspace-only modules keep arriving under a cross-surface banner.
- **The workspace as a package, or `apps/kobato`'s `appDirectory` pointed at it to keep one dev server.** It has one
  consumer and is not deployed alone; route types are written relative to the project root, and routes outside the app
  directory type as `unknown`.
- **The backend dev server in front, forwarding `/admin/*` to the workspace dev server.** Mirrors production, but
  forwards the HMR websocket and every dev-middleware path.
- **A design-system package that calls procedures**, or **its shared modules moved into `@kobato/api`.** The first stops
  being a design system; the second makes the contract depend on a design system and message catalogs.
- **`kobato` importing sayaka** for the modules both render. An app importing an app.
- **Keep `base` as a floor and publish it** — a grab-bag made a compatibility surface — or **put every shared helper in
  `api`, or every helper in `sdk`.** Only `api` is reachable from both sides of the wire, so front-only code there would
  make the contract depend on a UI stack; only `sdk` is front-side, so both-side code there would need a second copy in
  the backend.
- **Name the merged leaf `core`.** CONTEXT.md reserves **Core domain** for the language-backed concepts.
- **Let the workspace import `@kobato/api` directly and fork the front-end helpers** — the sdk with no importer after
  sayaka leaves, and the helpers duplicated — or **have the sdk re-export `@kobato/api`** — one specifier for sayaka, at
  the price of pass-through modules the repository bans.
- **Keep the document model inside the editor.** The backend imports a package that holds an editor; a pin describes the
  boundary, a dependency declaration enforces it.
- **Keep the workspace shell inside `@kobato/server`.** One entry instead of a `mount` hook, at the price of the API
  package knowing a front-end's URLs and assets.
- **Two published front-end packages** (a perimeter package and a browser package). The rule sayaka is built on is one
  dependency; the runtime halves are kept apart by subpath entries.
- **Keep route warmup in the workspace and repair the cap.** A working cap removes four chunks and leaves about 160
  small ones, downloaded for a session that is cache-cold once per browser.
- **Copy the workspace build into `apps/kobato/build/client`**, or resolve it through a package name: a cross-package
  copy step and a second source of truth for the asset root.

## Consequences

- Every public byte passes through sayaka as a procedure answer. Media and fonts pay a second hop and an oRPC
  serialization that a byte passthrough would not, and Range requests become contract shapes — the accepted price of one
  wire.
- A deployment runs two processes and configures no proxy: sayaka is the only listener browsers reach, `kobato` can sit
  on a private address, and the routing that keeps sessions, the authentication emails, and passkeys on one origin is
  inside sayaka — two forwarded path families, down from a proxy table with one row per public resource.
- A frontend feature that needs something from `kobato` has exactly one route — a procedure. The residual risk is
  discipline: an in-process shortcut, a process-state read inside a loader, or a forwarded path outside the two families
  is the failure mode, and the arch pins are what catch it. Every document render gains a network hop and a
  serialization pass per procedure call.
- Rate limits, audit, and analytics see the visitor only when the address is forwarded and the intermediary is trusted.
  Perimeter policy is uniform by construction — there is no second transport to keep consistent; per-route needs stay
  explicit, reviewable overrides rather than silent exemptions.
- Adding first-party application JSON touches `@kobato/api` and the server controller; drift fails at compile time, with
  the parity test and the arch pins as the runtime net. Anonymous-read eligibility lives with the procedure declaration,
  so adding the marker to a sensitive procedure is a one-line API-side change — the freeze tests on both sides are what
  make that line loud.
- External consumers get a typed, schema-first wire for free — including the public site's viewer interactions — and
  accept its document-oriented semantics (page views on reads, document-head descriptors on listings). Cross-origin
  deployment is read-only by policy: that is scope control, not a limitation scheduled to be fixed. They reach it
  through two packages whose manifests name what to install; the publishing format is still open (Implementation notes).
- `@kobato/api` gains runtime dependencies (`dompurify`, `date-fns`, `@date-fns/tz`, `jsdom`) and holds the semantics
  both sides execute; a consumer pays for them only through the subpaths it imports. The sanitize engine swap
  (`engine.node` ⇄ `engine.browser`) must be reachable by an external consumer.
- The kobato app grows by the design system and its tests; `packages/` holds six packages and an addon; the workspace
  graph is acyclic over every declared edge.
- Dev is three commands. A first navigation into each workspace section waits on its chunk with no pending state — a
  pending indicator is the fix if that ever reads as a dead click.
- The residual type risk is concentrated in the two assertions plus the oRPC-internal type coupling, and all are named,
  tested failure modes rather than folklore.
- ADR-0009's "sayaka is the parity reference" ends when sayaka leaves; until then a gap shows up first in the
  first-party frontend, during development, rather than in an external consumer's production.

## Adoption

The order kept every step green on its own — `pnpm run fmt`, `pnpm run lint`, `pnpm test`, `pnpm run build`; a step that
moved a build output or a boot path added `pnpm run split:smoke`.

**The split (2026-11-26).** `kobato` stopped using React Router for control flow; the wire carried what the document
needs (the server assembly, the minted CSRF token, `content.bootstrap`'s RUM bootstrap and install state, logout as a
procedure); `apps/sayaka` took the public routes, the document runtime, the RUM client, the warmup, and the document
perimeter, and forwards `/rpc/*`, `/admin/*`, and `/editor/*`; every public URL became a procedure pair, family by
family; the admin became a SPA; `likes`, `friends`, `notifications`, and `newsletter` were promoted and the first-party
set frozen; two binaries were built and the documents followed.

**The package topology (2026-11-27, 2026-11-29, 2026-12-01).** Front-end packages were sorted by what they may import —
the document shell and document facts, the comment editor beside its model, the contract's data hooks, `startKobato` in
`@kobato/server`, three dev commands, `tools/` by purpose, the front-end config factory; then the workspace moved home
to `apps/kobato`, the perimeter left sayaka for a package, icons became SVG files, and the demo became a SPA; then
`@kobato/ui` became `apps/kobato/src/ui/design`, `browser/*` and `cards/*` moved to the sdk, `base` was dissolved by the
placement rule, the document model left the editor, the workspace shell moved behind `startKobato`'s `mount`, and
sayaka's exit was prepared — the reference front, the published testing entry, the public packages' dependencies.

**Remaining.** sayaka's exit (§19), when its repository exists.

## Implementation notes

The adoption landed as decided. This section records what the tree added on top of the Decision and where it refined it.

**Wire additions the split required.**

- `content.bootstrap` carries the frontend RUM bootstrap (`rum`, null while the relay gate is inactive), the install
  state (`installState: 'noAdmin' | 'installed'`), the viewer's `email` on `currentUser`, and takes
  `{ scope: 'public' | 'workspace' }` — the i18n catalog scope of the calling document; the workspace SPA asks for
  `workspace`. It is the one public read that is also `installGateExempt`, so sayaka renders the install redirect and
  the home document from one call before an admin exists.
- Session listings carry server-derived `isCurrent` — the session cookie is httpOnly, so the client cannot know which
  row is its own.
- The analytics event id travels on the request header `x-kobato-analytics-event` (`ANALYTICS_EVENT_HEADER`); sayaka
  mints one UUID per document request so kobato's server-side page view and the browser beacon share one join key
  ([ADR-0004](0004-dual-track-device-environment-analytics.md)).
- The §8 resource answer unions live in `@kobato/api/contracts/primitives`: the text pair (`resourceOutputSchema`), the
  buffered-binary pair (`resourceBinaryOkSchema`), and the media union (`mediaResourceOutputSchema`).
- `public.webmentions.receive` and `public.observability.rumIntake` are `csrfExempt` and `installGateExempt`: their
  senders never carried a CSRF token, and both must answer before an admin exists. `rumIntake` adds `telemetryExcluded`
  and a 2 MiB `requestBodyLimit` backstop behind sayaka's own 1 MiB cap.
- The whole `account.setup` surface is `installGateExempt` — it is the pre-install flow, so a fresh instance's setup SPA
  can call it while the perimeter still 303s everything else; the CSRF guard and the controller-side install-state
  re-checks stay.

**Streaming media transport.** `public.fonts.embedded` and `public.storage.object` answer a top-level
`ReadableStream<Uint8Array>`; their status and headers — Range validators included — travel on the RPC response, marked
by `x-kobato-resource-stream` and captured by `createKobatoServerClient` (`takeResourceStream(procedure)`). An envelope
with a nested stream is not serializable in oRPC, and the standard RPCLink buffers every non-event-stream body — the
top-level stream plus the header capture is the only unbuffered shape
(`packages/api/tests/unit/client/create-server-client.test.ts`). External consumers therefore do not call these
procedures; they fetch such resources from the public origin URL.

**Tree refinements.** The six deployed feed URLs collapsed into `feeds.rss` / `feeds.atom` with the scope in the input;
the sitemap is `sitemap.xml`; the branding assets are one `branding.asset` procedure behind sayaka's fourteen registered
exact paths; the Open Graph, calendar, and avatar images are `images.og` / `images.calendar` / `avatar.image` binary
answers. The anonymous-read set is twenty-six leaves (`packages/api/tests/unit/public-read-meta.test.ts`).

**The package graph as landed.**

- `@kobato/db` keeps one import from the document model — `headless/equivalence`, the body-unchanged predicate behind
  entity revisions — so it depends on `@kobato/document`; what it stopped importing is the editor.
- The contract's types are its own: `SeoMetaDescriptor` (`floor/catalog/seo/meta`) took the place of an erased
  `import type { MetaDescriptor } from 'react-router'`, and a dead type-level wire check that type-imported `lexical` is
  gone — the parity between the wire schema and a real serialized editor state is a runtime test in `@kobato/document`
  (`tests/unit/headless/equivalence.test.ts`).
- The settings-bundle fixture lives at `@kobato/api/tests/utils/blog-settings` (the pure bundle) and the snapshot setter
  the backend's tests reset through at `@kobato/server/tests/utils/blog-settings`.
- `@kobato/sdk/styles/cards.css` carries the class list of the persisted headless card markup as `@source inline(...)`,
  so a front-end needs no editor stylesheet (`apps/kobato/tests/arch/tailwind-compile-contract.test.ts` compiles the
  public sheet against a reference). Inkling's two card zones keep lint hints naming sayaka's public entry; they repoint
  when sayaka leaves.
- The sdk's `components.json` sits at the package root and names the kobato workspace's design system and Tailwind entry
  — the sdk has no design system of its own — so it is never shipped. The two card-zone hints of inkling are the only
  other package-level lint hints.
- The public packages declare `dependencies`, `peerDependencies`, and `files: ["src"]`
  (`apps/kobato/tests/arch/public-packages-manifest.test.ts` pins the contract's external-specifier allow-list,
  type-only imports included, and that the manifests name every runtime import). **The publishing format is undecided**:
  `private` stays `true` and the export targets stay `.ts` until it is; a TS-source distribution additionally needs
  `@types/jsdom` as a dependency for the node sanitize engine's types.
- The reference front (`tools/pack/src/instance/reference-front.ts`) and `pnpm run sdk:smoke [--sea]` — ten checks over
  kobato behind it: the front's own document, the forwarded bootstrap answering kobato's envelope alike beyond the
  volatile `csrfToken`, the forwarded workspace shell with its nonce CSP, the forwarded `/editor/*` shell, a forwarded
  asset miss answering kobato's 404, the webmention cap answering 413 before kobato is contacted, the RUM relay's cap
  and compressed-batch veto, an in-range batch relayed `no-store`, and an unreachable upstream answering 502.
- `honoDevHost` strips Vite's own `--config` flag before the backend entry evaluates: the kobato server reads the same
  flag for `kobato.config.json`.

**Builds.** `pnpm run build` builds the workspace (`react-router build` → `apps/kobato/build/workspace/client`, plus the
prerender-only server build), then the backend bundle, then sayaka; `pnpm run sea:build` turns the two apps' outputs
into `dist-sea/kobato` + `dist-sea/sayaka`; sayaka's runtime configuration is environment variables only (`SAYAKA_HOST`,
`SAYAKA_PORT`, `SAYAKA_KOBATO_RPC_URL`, `SAYAKA_KOBATO_TIMEOUT_MS`, `SAYAKA_TRUSTED_PROXIES` in
`apps/sayaka/src/server/config.ts`). Verification suites: `pnpm run split:smoke [--sea]`, `pnpm run sdk:smoke [--sea]`,
`sea:smoke`, `sea:e2e`, `sea:browser` (local runs: `KOBATO_BROWSER_CHANNEL=chrome`), and `sea:package rename|archive`.

**Accepted behavior changes.**

- An unknown feed scope answers 404; kobato once rendered an empty feed.
- On an uninstalled instance sayaka 303s every public NAVIGATION to `/admin/setup` — including `/robots.txt` and
  `/sitemap.xml` — because every sayaka-served request also runs the root loader's bootstrap call. The 303 is a
  navigation gate (`isNavigationRequest`); sub-resource destinations continue to their resource route. `branding.asset`
  is `installGateExempt`, so the setup shell's logo and favicon answer 200 pre-install; the gated font/storage families
  answer an error status, not a redirect, when a sub-resource fetch races an uninstalled instance. A Webmention receive
  answers 404 where the old gate answered 303.
- Public resources answered by sayaka carry sayaka's document-header profile (nonce CSP, `Accept-CH`, the Webmention
  `Link`) and never `Set-Cookie` — the cookie relay fires on `text/html` only.
- Resource-family `429` / `503` answers carry plain-text bodies, and both inbound protocols answer a plain-text
  `502 Bad Gateway` when kobato is unreachable; every other protocol answer keeps kobato's JSON error shape.
- kobato's media answers carry `no-transform` in their `Cache-Control`, so a plain 200 font answer is no longer
  gzip-compressed on the kobato hop; a CDN honoring `no-transform` must deliver them as is.
- The setup install is bound to the verified token's fingerprint in the server: an expired or re-minted token blocks
  install regardless of what the client calls.
- Verified on the way (`2b4128cc1`): `@hono/node-server` builds inbound requests that fail undici's brand check, so
  Hono's `bodyLimit` threw for every forwarded bodied POST and the request-timeout middleware had never enforced its
  deadline. Both rebuild from the request's URL, the deadline is real, and the procedures whose legitimate client can
  exceed thirty seconds declare theirs on the contract.

**Known gaps.** sayaka has no server-side OpenTelemetry route tracing — the instrumentation that lived in the React
Router glue ([ADR-0007](0007-observability.md)) does not exist there; sayaka logs with pino only. sayaka has no
self-update surface: kobato self-updates from the admin console, sayaka is updated by replacing its binary.
