# Kobato working rules

## Verification and git

- Before committing, run `pnpm run fmt`, `pnpm run lint`, `pnpm run test`, and `pnpm run build`; use path filters for
  focused feedback, then run the full chain on the completed change.
- Use semantic English commits with an imperative lowercase subject. Do not commit unless the user asks.

## Placement judgment

- Put wire vocabulary and pure derivations shared by both sides in `api`, front-end-only composition in `sdk`, backend
  behavior in `server`, persistence in `db`, and app-specific behavior in its owning app. Prefer the owning domain over
  a new shared layer. Hono adapters live only in `@kobato/sdk/server/*`.
- Preserve deployed public, feed, image, WordPress-compatibility, and pagination URLs unless the user explicitly asks.
- Intra-package imports use full package paths (`@kobato/...`) in `packages/*` and `tools/*` (only `./+types/...` is
  exempt); `apps/kobato` and `apps/sayaka` use `@/`.

## Runtime and type judgment

- Never point a browser or live-instance suite at a production instance.
- Keep SSR-critical markup hydration-safe: a lazy fallback must match the resolved structure. Projected music-player
  markup and its hydrated paused card are parity-pinned.
- `no-unsafe-*`, `no-unnecessary-type-assertion`, and `no-explicit-any` are `error`: production uses `narrowWith`/Zod
  and zero bare `as`; tests use `testFixture` from `@kobato/api/tests/utils/type-fixture`.

## Styling

shadcn: `@theme` tokens, `cva`+`cn` variants, layout-only `className` (`no-restyle`); domain variants go in app
components.
