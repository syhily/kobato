# Kobato working rules

## Verification and git

- Before committing, run `pnpm run fmt`, `pnpm run lint`, `pnpm run test`, and `pnpm run build`; use path filters for
  focused feedback, then run the full chain on the completed change.
- Use semantic English commits with an imperative lowercase subject. Do not commit unless the user asks.
- Do not fix unrelated failures. Verify the user's real scenario, not only imports or compilation.

## Placement judgment

- Put wire vocabulary and pure derivations shared by both sides in `api`, front-end-only composition in `sdk`, backend
  behavior in `server`, persistence in `db`, and application-specific behavior in its owning app. Prefer the owning
  domain over a new shared layer.
- Preserve deployed public, feed, image, WordPress-compatibility, and pagination URLs unless the user explicitly
  requests a breaking change.
- Intra-package imports use full package paths (`@kobato/...`) in `packages/*` and `tools/*` (only `./+types/...` is exempt);
  `apps/kobato` and `apps/sayaka` use `@/`.
- Intra-package imports use full package paths (`@kobato/...`) in `packages/*` and `tools/*` (only `./+types/...` is exempt);
  `apps/kobato` and `apps/sayaka` use `@/`.

## Runtime judgment

- Never point a browser or live-instance suite at a production instance.
- Keep SSR-critical markup hydration-safe: a lazy fallback must match the resolved structure, or use an eager import or
  hydration-safe external-store gate. Projected music-player markup and its hydrated paused card are parity-pinned.
