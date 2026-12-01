# Sayaka UI conventions

`apps/sayaka/src/ui/` is sayaka's own UI — forked from the kobato workspace's design system as the starting point of its
own design and free to diverge. Nothing under `apps/sayaka` imports the kobato app
(`tests/arch/import-boundary.test.ts`); the only UI kobato's two front-ends share is the sdk's rendered music card.

- `design/` — the design-system fork: primitives (they mirror the workspace design system's role-named props and take no
  `className` from a caller, `shadcn/no-restyle`), the generic `lib/` helpers and hooks, `icons/brand/`, and `styles/`
  (the token sheet, typeset, base defaults, and dark variant, composed by `@/styles/public.css`).
- `document/` — the document runtime: `DocumentShell` / `DocumentProviders` / `document-head`, the provider stack, the
  document-facts contexts and hooks, the chunk-reload overlay, the font stacks, the theme-wipe view transition, and
  sayaka's own `InklingHostBridge` providing `@kobato/sdk/context/InklingHostContext` from sayaka's `useI18n` /
  `useTheme`.
- `notifications/` — the notifications family the public chrome renders, over `orpcQuery.public.notifications.*` and the
  frozen admin set. `comments/` — the Markdown comment surface beside sayaka's own comment features. `chrome/`, `post/`,
  `friends/`, `webmentions/`, `widgets/` — the product features that compose the fork (`chrome/use-logout.ts` is the
  forked logout hook).

Structure conventions follow the app: `PascalCase.tsx` components, `kebab-case.ts` modules, `use-kebab-case.ts(x)`
hooks, `kebab-case-context.tsx` contexts, no barrels, absolute `@/ui/...` imports.
