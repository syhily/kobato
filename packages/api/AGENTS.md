# `@kobato/api`

The contract: the Zod wire vocabulary (`src/contracts/`), the oRPC procedure metadata (`src/rpc/`) composed from it, the
React-free client transport (`src/client/`), and the contract floor (`src/floor/`) — React-free end to end, importing no
kobato package and no framework, not even as a type. An endpoint's wire schema and procedure metadata are declared here
and only here; controllers in `@kobato/server` implement them through the `implement*` bases and own no schema or route
metadata of their own.

## Layout

- `src/contracts/` — per-domain Zod schemas with their TS types derived in the same module (`z.output`). A wire type
  that is hand-written because both sides execute it (the loader-data read models, error descriptors, the WebAuthn JSON)
  gets a real schema annotated `z.ZodType<T>`, never a type-only `z.custom<T>()`: the TypeScript type checker proves the
  schema produces the type and the runtime validates the value. Three audience layers with a one-way direction: the root
  imports no audience layer, `public/` only itself and the root, `account/` may reach `public/`, `admin/` may reach
  `public/` and `account/`; vocabulary a second audience needs lives in the lower layer, never duplicated or shimmed.
  `public/` is the anonymous reads plus the viewer interactions promoted out of `account` (likes, friends,
  notifications, newsletter, the own-comment writes); `account/` is the workspace viewer surface; `admin/` the
  back-office. Root `primitives.ts` holds only generic wire vocabulary with no single domain owner: shared scalars and
  their named variants, output envelopes, the §-resource answer unions (text, buffered binary, streaming media), the
  error descriptor schemas, `zodIssueParams` (the ONE issue-params extractor), `zodMessageIdErrorMap` with
  `installZodMessageIds()` (the ONE Zod error map: the process-level `customError` hook that answers a
  `validation.zod.*` id for every message-less issue and records the interpolation values on the issue's `params`; it
  reads the issue and never the catalogs, because the client bundles load catalogs at runtime), and `splitMergePatch`
  for multi-column field updates. The admin content base (`content-admin-base.ts`) holds the shared content metadata
  declaration — the hand-authored `upsertMetaBaseSchema` / `adminMetaBaseDto` pair plus the field unions and parsed /
  pre-parse shape types derived from them (`ContentMetaFieldKey`, `ContentMetaInputFields`, `ContentMetaDtoFields`, the
  schema's `z.input` form); the backend's meta row/input types, the admin projection, and the editor meta drafts all
  derive from them, never re-spell the fields. PII-heavy admin rows keep their server-side model in `@kobato/server`; a
  UI-only helper never lives here, even when pure. `src/contracts/` imports no `@orpc/*` package and never `src/rpc/` or
  `src/client/` (`apps/kobato/tests/arch/base-react-free.test.ts`).
- `src/rpc/` — one module per RPC domain grouped by audience, mirroring the contract tree. Procedures are declared only
  with `defineProcedure({ method, path })` — the single `oc.meta(routeMeta(...), kobatoMeta(...))` call site; a plain
  `oc` procedure carries no route brand, so the composition root's `ContractRouteDeclarations` check in
  `src/contract.ts` fails closed and it cannot compile into the product tree. Its type parameters are `const`: a factory
  building paths from a generic base must type that base as `` `/${TBase}` ``. Every procedure also declares the shared
  error map (`error-map.ts` — one error per `COMMON_ERROR_STATUSES` code over the loose `{ descriptor, issues }` wire
  data shape), so a thrown `ORPCError` or translated `DomainError` with a matching code is reconciled into a defined
  error (`defined: true` on the wire) and the client's error union narrows to the declared codes with typed data; an
  undeclared code stays undefined and answers 400. `{ publicRead: true }` is the per-procedure anonymous-read
  declaration, written onto `~orpc.meta.kobato` through the `kobatoMeta` plugin and pinned at the type level — an
  explicit opt-in, never inferred from the HTTP method, and frozen by `tests/unit/public-read-meta.test.ts` (twenty-six
  public reads). A separate `csrfExempt` meta is frozen to the anonymous device beacon, the backup download, the two
  author music media GETs, and the two inbound protocols; it never implies anonymous access. `requestTimeoutMs`,
  `requestBodyLimit`, `installGateExempt`, and `telemetryExempt` compose on one procedure; the server derives its policy
  sets from this metadata instead of parallel path tables.
- Two URL surfaces, never conflated: the route `method`/`path` metadata is a REST-style compatibility record of deployed
  historical URLs — it must never drift and no REST surface is mounted from it; the `/rpc/*` transport URLs derive from
  the ROUTER TREE KEYS (`apiContract.public.content.home` answers at `/rpc/public/content/home`), so tree keys ARE
  transport URLs. oRPC v2's nested client nodes are functions, so a tree key that names a `Function.prototype` member
  (`apply`, `call`, `bind`, …) is shadowed on every client — `friends.apply` became `friends.submit` and
  `admin.update.apply` became `admin.update.start` for exactly this reason; a new key must never be one of those names.
- `src/{public,account,admin}-contract.ts` and `src/contract.ts` are the composition roots — they compose domains and
  never declare or re-export procedures. `account` carries only authentication, install, self, passkey, and the
  my-comments reads; `createKobatoPublicClient` exposes none of it. `public.content.bootstrap` carries the viewer's
  `currentUser` (with `email`), the frontend RUM bootstrap (null while the gate is inactive), and the install state; it
  is the one public read that is also `installGateExempt`, so the split frontend renders both the install redirect and
  the home document from it before an admin exists, and its optional `scope` input selects the UI message catalog the
  calling document needs. The document-like resources live in their own domains (`feeds`, `sitemap`); the two inbound
  protocols are procedure pairs too (`webmentions.receive`, `observability.rumIntake`), neither a `publicRead`.
- `src/client/` — the React-free transport, ambient-free (no singleton, no CSRF store, no `location`; ambient assembly
  is the consumer's — `@kobato/sdk/browser` is the built-in frontends').
  - `createKobatoClient({ url, fetch?, getHeaders? })` — `url` is the FULL RPC URL (`https://host/rpc`), never the site
    origin. `createKobatoPublicClient` is the headless public seam: the same transport narrowed to `publicContract`, a
    type-level guarantee that external consumers reach only `/rpc/public/*`.
  - `createKobatoServerClient({ url, request, clientAddress?, analyticsEventId?, requestTimeoutMs?, fetch? })` is the
    request-scoped server assembly returning `{ client, responseHeaders }`: it forwards only an allowlisted header set
    from the inbound `Request` (cookies, user-agent, accept-language, referer, purpose and sec-purpose, trace and
    `sec-ch-ua*` — never `x-csrf-token`, `host`, or inbound proxy-address headers), sends `X-Forwarded-For` only from
    the caller-derived `clientAddress`, composes the abort signal from the inbound request and the per-call option, and
    accumulates every `Set-Cookie` into `responseHeaders` in order. Its deadline is the `TimeoutLinkPlugin` it passes
    through `createKobatoClient`'s `plugins`: one timer per call, sized by `requestTimeoutMsForProcedure(path)`
    (`client/request-timeout.ts` — 30 s by default, a procedure's declared `requestTimeoutMs` when larger, derived from
    the contract meta), held until the call returns — a body that stalls after the headers is cut off, while the
    captured resource stream, taken once the call has returned, is never cut. `boundedUpstreamSignal` in the same module
    is the Hono forwarder's twin (the sdk's `forward.ts`, a raw fetch with no link to time it), not the RPC client's.
    The optional `analyticsEventId` travels as `X-Kobato-Analytics-Event` (`client/analytics-event.ts`).
    `client-address.ts` is the visitor-address derivation both perimeters share.
  - `resource-stream.ts`: a streaming answer is a top-level `ReadableStream` marked by `x-kobato-resource-stream` —
    oRPC's serializer silently drops a stream nested in an envelope, and the standard RPCLink buffers every non-event
    body, so `createKobatoServerClient` captures such responses per procedure path (status, headers minus the marker,
    body) and exposes them take-once through `takeResourceStream(procedure)`. This is the ONLY buffered-free path
    (`tests/unit/client/create-server-client.test.ts`). `error.ts` decodes wire payloads — `extractApiErrorMessage` and
    `apiErrorDescriptorKey` read the ERROR payload, `isApiAccepted` is a RESPONSE-payload guard; keep the two sides
    distinct.
- `src/floor/` — the contract floor: the wire's message vocabulary and the semantics the backend and the front-ends both
  execute, kept beside the contract so it imports no workspace package: the site-owned asset grammar, the role and
  trusted-proxy vocabulary, the public read models and listing loader data, the locale tables and UI message catalogs
  (their ids are the wire's error vocabulary), the stored body's ARTICLE wire schema with the node whitelists, the
  Section schemas and registry with the cache declaration layer, and the isomorphic helpers — the sanitize policy, the
  CSP builder, the settings readers that take an explicit bundle (no ambient state), display formatting and site dates,
  the SEO meta builder (its descriptors are the contract's own `SeoMetaDescriptor`, a structural subset of React
  Router's), the body and comment readers, the thumbhash codec, the slug engine and grammar (`toSlug`, `SLUG_PATTERN`,
  `slugShapeSchema` — the one `slugify` configuration every slug in the workspace derives from, and the shape it must
  have), the private-address grammar. The server-only half (secrets, server catalogs, projections, telemetry protocol)
  is `@kobato/server/floor`.
- `src/floor/settings/sections/` — the Section table. `sections.ts` is the import-free section list, the only settings
  module a browser bundle may import without pulling the schemas; `sections/registry.ts` holds `SECTION_REGISTRY`, one
  row per Section — scope, bundle key, stored schema, optional write and admin schemas, defaults — beside everything
  derived from the rows and compile-pinned to them: `BundleKey`/`BUNDLE_KEYS`, the strict and nullable bundle shapes
  (`settingsBundleShape`, `blogSettingsBundleShape`, each `satisfies Record<BundleKey, z.ZodType>`), and
  `adminSchemaOf(section)`. A new Section is its module, its line in the list, its registry row, and the two shape rows
  the pins force; the admin save union in `contracts/admin/settings.ts` is pinned to the rows the same way, so a missing
  arm is a compile error. `settings/cache-bucket.ts` is the cache-bucket vocabulary — the prefix pattern, the TTL
  bounds, and the reserved and protected prefixes — that the cache Section schema and the workspace's cache form both
  read. `settings/secret-masks.ts` is the mask-key vocabulary `SecretMasks` derives from — the secret fields themselves
  are the server's (`@kobato/server/floor/settings/secrets`).
- `src/floor/sanitize/` — the isomorphic DOMPurify stack: per-strategy allowlists, the node engine (jsdom, the one node
  exception in the package) and the browser engine, `sanitizeHtmlString`, and `escape-html`. The client bundle swaps the
  node engine through the sanitize engine alias (`tools/pack/src/vite/sanitize-engine-alias.ts`,
  `apps/kobato/tests/arch/client-bundle.test.ts`).

## Rules

- External deps are exactly the manifest's (`apps/kobato/tests/arch/public-packages-manifest.test.ts`): `zod`,
  `dompurify` + `jsdom`, `date-fns` and `@date-fns/tz`, `@formatjs/icu-messageformat-parser`, and `slugify` as
  dependencies; `@orpc/contract` and `@orpc/client` as peers — the wire library a consumer and the server must hold in
  one copy. No module under `src/` imports `react`, `@orpc/tanstack-query`, or `@tanstack/react-query`, no browser-only
  globals, no logger, and no ambient mutable state; `globalThis.fetch` is only the default fetch adapter. A published
  package reads no compile-time global.
- No barrel `index.ts`, no re-exports; `exports` maps `./*` onto `src/` and `./tests/*` onto `tests/` with explicit
  `.ts` targets (Vite's config loader hands this package to plain Node). `files` is `["src"]`: the `./tests/*` entry is
  workspace-only.
- Every schema is a module-level literal — the criterion behind `zod/no-function-scoped-schema` and
  `zod/no-dynamic-schema-value` (`pnpm run lint`). No schema factory and no schema built inside a function: a
  parameterized helper becomes a named constant per use (`safeBoolean`, `optionalNote`), its chain is inlined, or the
  shared logic moves into a plain function that an inline refine callback calls (`checkLexicalNodePolicy`). A method
  call on an imported schema is not static (`isoDateTime.nullable()`): the defining module exports the variant
  (`nullableIsoDateTime`, `optionalSafeBoolean`, `coerceBooleanDefaultTrue`) or the caller composes through `z.*`
  (`z.union([schema, z.null()])`, `z.array(schema)`, `z.object({ ...schema.shape })` to extend across files).
- oRPC validates every procedure output on the server and hands the parsed value to the wire, so a `z.object` output
  strips undeclared keys: a loader-data output is a `z.looseObject` annotated with its hand-written type
  (`src/floor/catalog/schema.ts`), and third-party JSON the contract does not own is a validated
  `z.custom<T>(guard, message)` (`src/contracts/account/passkey.ts`).
- Zod's default copy is translated completely or not at all: `validation.zod.*` names every type, bound origin, and
  string format the installed Zod can raise, and `tests/unit/zod-message-translations.test.ts` derives that inventory
  from Zod's own factories — an upgrade that raises a new name fails there before a raw token can reach a user. The
  error map is defined here and installed by each process entry (`apps/kobato/tests/arch/zod-message-ids.test.ts`),
  never on import: configuring a consumer's Zod is not a public package's side effect.
- `z.string().trim()` is for single-line user input. `.trim()` is a transform, so it never wraps wire copy whose
  whitespace is content — the UI catalogs, error descriptors, rendered HTML, the stored Lexical nodes, export and
  resource bodies — nor a typed secret: passwords, passphrases, and keys (config secrets included) keep the exact bytes
  their owner typed, so a padded password still matches its stored value and a padded key still derives the same
  ciphertext. Shared verbatim vocabulary comes from `verbatimStringSchema` and its variants
  (`src/floor/utils/verbatim-string-schema.ts`); a bounded or messaged secret/body schema states its own `z.string()`
  literal under a targeted `zod/prefer-string-schema-with-trim` directive (the two `z.instanceof(Blob)` schemas — the
  `fileSchema` upload input and the `resourceBinaryOkSchema` body output — carry the only `zod/no-dynamic-schema-value`
  ones). A validity check reads the raw value: its refine runs before any trim.
- Auth, CSRF, rate limits, tracing, and the `HandlerContext` stay server-side: a contract carries only transport-visible
  metadata, never behavior. Comment bodies are plain Markdown strings bounded by `COMMENT_BODY_MAX_CHARS`; the
  `public.comments.preview` procedure answers the prerendered HTML without persisting and is rate limited separately
  from posting.
- Tests: `tests/unit/` (`api-unit` with its `api-iso-unit` twin, `@kobato/test/projects/api-projects.ts`) pins contract
  shapes, route method/path values, the `defineProcedure` factory, and the frozen `publicRead` key set;
  `tests/unit/client/` pins the transport factory and wire error decoding; `tests/unit/floor/` pins the floor beside its
  subjects. `tests/utils/catalog.ts` is the workspace-canonical content and DTO fixture. The kobato-backend double is
  the sdk's testing kit (`@kobato/sdk/testing/stub-kobato`), so nothing under this package reaches `@orpc/server`.
