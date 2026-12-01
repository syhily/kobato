# Sayaka style-entry conventions

`apps/sayaka/src/styles/` owns sayaka's single surface Tailwind compilation. `public.css` composes the forked design
partials (the token sheet — imported non-reference because this one compile is the only token emission on the public
document — and the typeset sheet), `@kobato/sdk/styles/cards.css` (the rendered-card partial, which carries the
persisted headless markup classes inline, so sayaka needs no editor stylesheet), the local ui partial
(`../ui/styles/public.css`, which owns the `@source '..'` scan of the whole `src/ui` tree and anchors the public
surface's theme-hook classes as declaration-free selectors), and the local `cursors.css`, scanning the routes, the root,
and the runtime trees. The same ownership contract as `apps/kobato/src/styles/AGENTS.md` applies: one compile per
surface, partials own their `@source`, and route modules import only `@/styles/public.css` — never cards.css or a design
partial. Sayaka imports no workspace stylesheet: its tokens, typeset, base defaults, and dark variant are its own copies
under `src/ui/design/styles/`. `apps/kobato/tests/arch/tailwind-compile-contract.test.ts` pins this surface's exact scan
set, the resolution of every `var()` reference the public document loads, and the base border default following the
sheet's preflight.
