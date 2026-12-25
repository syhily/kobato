# Kobato working rules

## Git and verification

- Before committing run `pnpm run fmt`, `pnpm run lint`, `pnpm run test`, `pnpm run build` (path filters for focused
  feedback, full chain when done). Semantic imperative lowercase commits; commit only when asked.

## Placement

- Wire vocabulary/pure derivations in `api`, UI composition in `sdk`, backend in `server`, persistence in `db`, app
  behavior in its owning app; prefer owning domain over new shared layers. Hono adapters only in `@kobato/sdk/server/*`.
- Preserve deployed public, feed, image, WordPress-compat, and pagination URLs unless explicitly asked.
- Package-internal imports use `@kobato/...` in `packages/*` and `tools/*` (only `./+types/...` exempt); `apps/kobato`
  and `apps/sayaka` use `@/`.

## Runtime, types, tests

- Never point browser/live suites at production. SSR markup must be hydration-safe (lazy fallback matches resolved
  structure; music-player card parity-pinned).
- `no-unsafe-*`, `no-unnecessary-type-assertion`, `no-explicit-any` are `error`: zero bare `as` in production
  (`narrowWith`/Zod); tests use `testFixture` from `@kobato/api/tests/utils/type-fixture`.
- Own server state per `AppRuntime` instance, not module singletons. Tests are isolated (`threads`, per-file in-memory
  DB, order-independent): never mock `@kobato` modules, module spies, `react-router`, or `sonner` — inject ports and
  assert real state/`toast.getToasts()`/data-router URLs.

## Styling

shadcn: `@theme` tokens, `cva`+`cn` variants, layout-only `className` (`no-restyle`); variants in app components.
