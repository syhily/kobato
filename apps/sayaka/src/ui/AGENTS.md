# Sayaka UI conventions

`apps/sayaka/src/ui/` is sayaka's own UI — forked from `@kobato/ui` as the starting point of its own design and free to
diverge. Nothing under `apps/sayaka` imports `@kobato/ui` (`tests/arch/import-boundary.test.ts`); the only UI kobato's
two front-ends still share is inkling's cards (`@kobato/inkling/cards/*` + `cards.css`).

- `design/` — the design-system fork: `components/` (the primitives, PascalCase files — they mirror `@kobato/ui`'s
  role-named props `size` / `variant` / `block` / `radius` … and take no `className` from a caller, `shadcn/no-restyle`;
  the fork-only variants are Button `like` / `neutral-brand` / `lg-wide`, Input `canvas` / `canvas-line` / `align`,
  Textarea `canvas`, Tooltip `widget-title`, DropdownMenuLabel `stack`, BrandLogo `fit="nav"`), `lib/` (the generic
  helpers and hooks, kebab-case), `icons/brand/` (the social svg marks + `brand.ts`), and `styles/` (the token sheet
  `tokens.css`, `typeset.css`, `base-defaults.css`, `dark-variant.css` — composed by `@/styles/public.css`, which also
  declares the `text-link` `@utility`).
- `document/` — the document runtime: `DocumentShell` / `DocumentProviders` / `document-head`, the provider stack
  (`ThemeProvider`, `I18nProvider`, `LocaleSyncProvider` + `locale-sync`), the document-facts contexts and hooks,
  `ChunkReloadOverlay` with the `design/lib/chunk-*` store, `font-stacks`, the theme-wipe `view-transition`, and
  sayaka's own `InklingHostBridge` providing `@kobato/inkling/context/InklingHostContext` from sayaka's `useI18n` /
  `useTheme`.
- `notifications/` — the notifications family the public chrome renders (drawer, badge, panes, compose,
  `notification-meta`), over `orpcQuery.public.notifications.*` and the frozen admin set.
- `comments/` — the comment surface: `CommentMarkdownEditor`, `CommentContentHtml`, and their Markdown helpers beside
  sayaka's own comment features (`comment-item/`, `Comments.tsx`, …).
- `chrome/`, `post/`, `friends/`, `webmentions/`, `widgets/` and the root files — the product features that compose the
  fork; `chrome/use-logout.ts` is the forked logout hook.

Structure conventions follow the app: `PascalCase.tsx` components, `kebab-case.ts` modules, `use-kebab-case.ts(x)`
hooks, `kebab-case-context.tsx` contexts, no barrels, absolute `@/ui/...` imports.
