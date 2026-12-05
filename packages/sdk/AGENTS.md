# `@kobato/sdk`

The kit for an application standing in front of a kobato backend: the Hono layer forwarding `/rpc`, `/admin`, and
`/editor` to kobato, the two inbound protocol relays (RUM intake, Webmention receive), the trusted-proxy visitor
address, the scheme fix, the browser assembly, the rendered-card runtime, and the testing kit. It depends on
`@kobato/api` and nothing else of kobato; `@kobato/server` implements the contract and never depends on the sdk. Its
consumers are `apps/sayaka` (which maps its `SAYAKA_*` configuration into the options and composes the middlewares in
`configurePerimeter`), the kobato workspace, and the editor (the cards and the host context).

## Rendered cards (`src/cards/`) and the host context (`src/context/`)

The rendered card family hosts mount outside the editor: `cards/music-player/` (the `MusicPlayerCard` and its parts),
`cards/use-music-playback.ts`, `cards/use-music-players.tsx` (the projected-body hydration hook that mounts
`MusicPlayerCard` onto the `.aplayer[data-*]` mount points the backend persists into `body_html`, re-providing the host
context into each detached root), and `cards/use-media-query.ts`. The backend projects those mount points, so a
front-end that wants working players hydrates them with this runtime — that is why it is public surface.
`context/InklingHostContext.tsx` is the host context the cards and the editor read (a locale, a translator, a resolved
theme); each front-end provides it from its own providers, the editor imports the card and the context from here, and
the sdk never imports the editor.

- `styles/cards.css` is the product-token card partial every surface composes first: the `@theme inline` bridge, the
  shared card utilities, `@source '../cards'`, and the class list of the persisted headless card markup carried as
  `@source inline(...)` so a front-end needs no editor stylesheet
  (`apps/kobato/tests/arch/tailwind-compile-contract.test.ts` compiles the public sheet against a reference and fails on
  any missing rule).
- The paused skeleton of `MusicPlayerCard` stays structurally identical to the headless `musicPlayerFallbackHtml` —
  pinned in the editor's tests.
- Tests: `tests/web/cards/` under the `sdk-web-unit` project (vmThreads, jsdom); `tests/utils/{host,stub-match-media}`
  are the host-context wrapper and the match-media stub the editor's tests import too.

## Browser assembly (`src/browser/`)

The built-in frontends' ambient, UI-bound assembly — the one React-bound part of the kit: `client.ts` (the browser
singleton `orpc` + `setCsrfToken` — the CSRF token store and the same-origin `/rpc` URL default, delegating to
`createKobatoClient`), `orpc-query.ts` (the TanStack Query binding), `query-client.ts` (the app's `QueryClient`
factory), and `use-notifications.ts` (the contract's data hooks over `public.notifications.*`, with the read-state cache
patching). Nothing else under `src/` imports it, and neither does `@kobato/server` or `@kobato/db`. **A browser hook
imports the contract, the client, and TanStack Query — never a UI package, never message copy, never a consumer's route
data** (`apps/kobato/tests/arch/base-react-free.test.ts` proves every entry of the ban list, type-only imports
included).

## Language-neutral glyphs (`src/ui-symbols.ts`)

The one table of symbols the editor and the workspace both render — the dimension separator, the remove glyph, the
revision prefix, the keycap labels (`⌘`, `⌃`, `⌥`, `Ctrl`, `Alt`), the search shortcut key — as `UI_SYMBOLS`, imported
as `@kobato/sdk/ui-symbols`. A symbol is never written as a literal at its render site, which is what keeps it out of
the workspace's hardcoded-copy scan; the table is the only place these literals exist and
`tests/unit/ui-symbols.test.ts` pins its exact contents, so adding an entry is a deliberate act and interface copy never
hides behind it.

## Testing kit (`src/testing/`)

A published entry — the fixtures a front-end's tests need to run without a backend and to track the contract:
`stub-kobato.ts` (`createStubKobato` / `installStubKobatoFetch`, the generic kobato-backend double — stubbed procedures
behind a real oRPC `RPCHandler` over `os.handler`, the bootstrap fixture, the call log; the install seam swaps
`globalThis.fetch` so a consumer's real `createKobatoServerClient` transport rides the stub) and `notifications.ts` (the
notification cache fixture, driving the browser assembly's `QueryClient` cache — the one sdk module outside `browser/`
that touches TanStack Query). The handler maps are keyed by `StubRoute`, the dotted leaf paths derived from
`apiContract`, so a misspelled or renamed procedure path fails to compile; the install seam's request log carries each
relayed request's forwarded-for and CSRF (`x-csrf-token`) headers. Consumers import them as
`@kobato/sdk/testing/<name>`; the sdk's own relay tests and sayaka's resource/protocol pins are the reference users.

## Contract

- **The package takes its facts as options and never reads an environment variable.** `KobatoHonoOptions`:
  `kobatoOrigin` (the backend's origin the forwarded families target), `kobatoRpcUrl` (the full RPC URL the relay client
  calls), `requestTimeoutMs` (the response-header timeout bounding the upstream fetch), `trustedProxies` (IP/CIDR
  entries beyond loopback that may carry proxy headers), and `getLogger(scope)` returning the minimal `HonoLayerLogger`
  shape — the package never imports pino or a consumer's logger module.
- **One factory**: `createKobatoHono(options)` returns the four middlewares — `schemeFix`, `forwardKobatoFamilies`,
  `rumIntakeRelay`, `webmentionReceive` — plus the bound `visitorAddress(request, directPeer)` and the pure
  `getDirectRemoteAddress(c)`. They are generic over Hono's environment so a consumer's `Hono<Env>` composes them; they
  read no consumer context variables.
- Wire behaviour is pinned by `apps/sayaka/tests/arch/public-surface.test.ts` and must stay byte-for-byte: the forwarded
  family list, the inbound header stripping (hop-by-hop; spoofable proxy headers dropped and re-derived;
  `accept-encoding: identity` asked upstream) and the response stripping (hop-by-hop plus `content-encoding` /
  `content-length`; `set-cookie` preserved), `redirect: 'manual'`, streamed bodies both ways, the bounded upstream fetch
  (released once kobato's headers arrive), and `504` / `502` plain text. Because `content-length` is stripped and the
  body streams, every forwarded bodied request reaches kobato chunked — the backend's body limits must accept chunked
  bodies. The trust gate is shared: a loopback peer is trusted, otherwise the peer must match `trustedProxies`.
- External deps are exactly the manifest's (`apps/kobato/tests/arch/public-packages-manifest.test.ts`): `@kobato/api`,
  `lucide-react`, and `cn` as dependencies; `hono`, `@orpc/client`, `@orpc/contract`, `@orpc/tanstack-query`,
  `@tanstack/react-query`, `react`, `react-dom`, and `@orpc/server` (the testing kit's stub) as peers — the frameworks a
  consumer and the sdk must hold in one copy. The sdk declares no other kobato package, never `packages/server`,
  `packages/db`, or `packages/fonts`, never an app. `files` is `["src"]`; the `components.json` at the package root is a
  lint hint naming the kobato workspace's design system and `admin.css`, and never ships.

## Tests

`tests/unit/` mirrors `src/` and runs under the `sdk-unit` project with its `sdk-iso-unit` twin for the mock-registering
file (`@kobato/test/projects/sdk-projects.ts`). `tests/unit/browser/` pins the browser singleton assembly and the
notifications hook's read-state cache patch (a real `QueryClient`, mock-free); the relay tests ride the testing kit's
stub. Run with `pnpm test packages/sdk`.
