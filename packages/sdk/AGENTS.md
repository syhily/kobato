# `@kobato/sdk`

The sdk for an application standing in front of a kobato backend (ADR-0009's headless deployment, ADR-0012 §5): the Hono
layer with the forwarding of `/rpc`, `/admin`, and `/editor` to kobato, the two inbound protocol relays (RUM intake,
Webmention receive), the trusted-proxy visitor address, and the scheme fix. It depends on `@kobato/api` and nothing else
of kobato; `@kobato/server` implements the contract and never depends on the sdk. Consumed by `apps/sayaka`, which maps
its `SAYAKA_*` configuration into the options and composes the middlewares in `configurePerimeter`.

## Contract

- **The package takes its facts as options and never reads an environment variable** (`process.env`, `import.meta.env`).
  `KobatoHonoOptions` (`src/options.ts`): `kobatoOrigin` (the backend's scheme+host origin the forwarded families
  target), `kobatoRpcUrl` (the full RPC URL the relay client calls), `requestTimeoutMs` (the response-header timeout
  bounding the upstream fetch), `trustedProxies` (IP/CIDR entries beyond loopback that may carry proxy headers), and
  `getLogger(scope)` returning the package's minimal `HonoLayerLogger` shape (`error` only) — the package never imports
  pino or a consumer's logger module.
- **One factory** (`src/create-kobato-hono.ts`): `createKobatoHono(options)` returns the four middlewares — `schemeFix`,
  `forwardKobatoFamilies`, `rumIntakeRelay`, `webmentionReceive` — plus the bound `visitorAddress(request, directPeer)`
  and the pure `getDirectRemoteAddress(c)`. The middlewares are generic over Hono's environment (`E extends BlankEnv`)
  so a consumer's `Hono<Env>` composes them; they read no consumer context variables.
- Wire behaviour is pinned by `apps/sayaka/tests/arch/public-surface.test.ts` and must stay byte-for-byte: the forwarded
  family list, the inbound header stripping (hop-by-hop, spoofable proxy headers dropped and re-derived —
  `x-forwarded-for` from the visitor address, `x-forwarded-proto` from the scheme-fixed request URL, every inbound
  `x-forwarded-*` dropped by prefix, `accept-encoding: identity` asked upstream) and the response stripping (hop-by-hop
  plus `content-encoding`/`content-length`, `set-cookie` preserved), `redirect: 'manual'`, streamed bodies both ways,
  the bounded upstream fetch (`requestTimeoutMsForUrl` raises a forwarded procedure's declared `requestTimeoutMs` when
  larger, released once kobato's headers arrive), `504 Gateway Timeout` / `502 Bad Gateway` plain text on timeout /
  unreachable upstream. Because `content-length` is stripped as hop-by-hop and the body streams (`duplex: 'half'`),
  every forwarded bodied request reaches kobato chunked — the backend's body limits must accept chunked bodies.
- The two relays key kobato's rate limits on the forwarded visitor address through the request-scoped relay client
  (`src/relay-shared.ts`, internal to the package, over `createKobatoServerClient`; it also holds the capped body read
  both relays share): `rumIntakeRelay` answers `POST /api/rum/intake/*` with `Cache-Control: no-store` on every answer,
  vetoes compressed batches (415), caps the read at 1 MiB (413, declared length checked before the read), and re-emits
  the `public.observability.rumIntake` envelope (202 empty; `{error:{message}}` for the error statuses with the
  envelope's `Retry-After`); `webmentionReceive` answers `POST /webmention` with the 16 KiB form cap (413), accepted →
  202 `{"status":"pending"}`, invalid/disabled → 400/410, decoded `ORPCError`s re-emitted as
  `{error:{code,message,descriptor}}`.
- The trust gate is shared: a loopback peer is trusted (the same-host reverse-proxy topology), otherwise the peer must
  match `trustedProxies`; untrusted peers are used verbatim and their proxy headers ignored.
- The pure helpers stay exported for tests and for the consumer's document pipeline (`src/visitor-address.ts`:
  `visitorAddress`, `getDirectRemoteAddress`, `isLoopbackAddress`; `src/forward.ts`: `isForwardedPath`,
  `buildForwardedRequestHeaders`, `stripHopByHopResponseHeaders`).
- Imports `@kobato/api` (the server client, the request-timeout metadata, the visitor-address derivation, the
  observability contract, and the floor vocabulary `floor/auth/trusted-proxy` + `floor/utils/unsafe-cast`), `hono`, and
  `@orpc/contract` (`ORPCError` in the webmention relay) — the sdk sits beside the contract on the `api` ← `sdk` step
  (beside `api` ← `base`) and declares `@kobato/api` alone, never `packages/server`, `packages/db`, or `packages/fonts`,
  never an app (`apps/kobato/tests/arch/package-dag.test.ts`).

## Tests

`tests/unit/` mirrors `src/` and runs under the `sdk-unit` Vitest project (`tests/vitest.config.ts`, node, threads),
built by the `sdkUnitProject` factory in `@kobato/test/projects/sdk-unit.ts`. The relay tests ride the generic kobato
stub from `@kobato/api/tests/utils/stub-kobato` (`installStubKobatoFetch` — the real `createKobatoServerClient`
transport over a stubbed `globalThis.fetch`). Run with `pnpm test packages/sdk`.
