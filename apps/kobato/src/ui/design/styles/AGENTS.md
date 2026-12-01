# Design-system style conventions

`apps/kobato/src/ui/design/styles/` contains only host-agnostic design-system partials — never a product import, a
product scan graph, or additional product styles (`tests/unit/ui/design/contract/style-ownership.test.ts`). Product
compilation entries and `@source` graphs belong to the app; only the page-editor host chrome
(`apps/kobato/src/ui/styles/inkling-editor.css`) is the workspace's.

## Generic styles

- There is no design-system compilation entry. The workspace's `apps/kobato/src/styles/admin.css` imports `tailwind.css`
  and `typeset.css` and scans the whole `src/ui` tree through the admin partial, so every utility the document shell,
  the shared document modules, the wire features, and the comment surface use is emitted by the one document stylesheet;
  the Inkling demo copies the token and typeset sheets into its own compile.
- `dark-variant.css` is the single `dark` variant (`.dark` class, or `prefers-color-scheme` when unset) — import it
  unlayered before any utility compile, and never re-declare it in a partial composed into an app surface
  (`apps/kobato/tests/arch/tailwind-source-ownership.test.ts`).
- `base-defaults.css` is the base-layer border default every Tailwind compile must emit after its own preflight;
  `tailwind.css` imports it, so every surface that takes the token sheet emits it.
- `tailwind.css` is the shared token partial, not a standalone entry: the tokens (`:root` / `.dark` / P3), the
  `@theme inline` bridge, the `sidebar` variant, the transition/filter/layout `@utility` helpers, the primitive
  `data-slot` rules that keep arbitrary values out of the components, and the unlayered `[data-sortable-motion]` rule
  the sortable adapter switches on (outside the utilities layer so dnd-kit's transition beats any `transition-*` class).
  No `@import 'tailwindcss'`, no product `@source`. A helper only one app uses belongs to that app's own partial, never
  here.
- `typeset.css` is the reusable content typography; `.typeset` precedes `.typeset-post` / `.typeset-comment` at the same
  specificity — source order is contractual. Editor text-decorative lengths use EM for canvas-zoom compatibility. It
  also anchors the comment surface's theme-hook classes as declaration-free selectors for
  `tailwindcss/no-unknown-classes`.

## Design tokens

- Every custom property behind a utility is declared in `@theme inline` in `tailwind.css` AND registered in
  `apps/kobato/src/ui/design/lib/cn.ts`, which extends the project's token namespaces so custom tokens land in the
  correct merge group (`tests/unit/ui/design/contract/tailwind-tokens.test.ts`).
- No arbitrary-value syntax for design-system or size tokens — declare a named token and its merge group instead. Never
  write `dark:bg-foo` on a tier-1 token — the `.dark` rebind handles the switch. Adjacent dark surface tiers stay 3–8 L
  apart; no `--line-*` token shares a value with a `--surface-*` token.
- Border roles: `border-border` for containers, cards, dividers; `border-line-muted` for control outlines — never
  `border-input`, `border-line`, or `border-ga-300` as resting control colors.
- Shadow tiers: `shadow-card` (public content cards), `shadow-raised` (admin cards/stat tiles), `shadow-popover`
  (menus), `shadow-modal` (dialogs/sheets). Do not mix card and raised silhouettes in one view.
- `tailwind.css` owns the default `--font-body` / `--font-serif` chains (zh-CN at `:root`, the `:lang(...)` overrides) —
  keep them in lockstep with `DEFAULT_FONT_STACKS` in `apps/kobato/src/ui/design/lib/font-stacks.ts`, the map the
  document shell's head planner appends to the configured font stacks.
