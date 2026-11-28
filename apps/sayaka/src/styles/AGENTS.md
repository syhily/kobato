# Sayaka style-entry conventions

`apps/sayaka/src/styles/` owns sayaka's single surface Tailwind compilation: `public.css` composes
`@kobato/inkling/styles/cards.css` + `@kobato/comments/styles/comments.css` + the local ui partial
(`../ui/styles/public.css`, the dissolved web-public tree)

- local `cursors.css`, scanning `routes`, `root.tsx`, `document`, `rum`, and `route-warmup`. The document shell,
  `BrandLogo`, `Image`, the locale-sync notice, the reload overlay, and the wire features (the notifications family,
  `use-logout`) are `@kobato/ui` sources: their utilities are emitted by the design system's own `ui.css` (imported
  eagerly by `root.tsx`), not by this compilation. The same ownership contract as `apps/kobato/src/styles/AGENTS.md`
  applies: one compile per surface, partials own their `@source`, the entry takes `@kobato/ui/styles/tailwind.css` as
  reference plus the emitted `base-defaults.css`, and route modules import only `@sayaka/styles/public.css` — never
  cards.css, web partials, or `ui.css`. The compile contract pins this surface's exact scan set and `source(none)` root,
  the resolution of every `var()` reference the public document loads, and the base border default following the sheet's
  preflight (`apps/kobato/tests/arch/tailwind-compile-contract.test.ts`).
