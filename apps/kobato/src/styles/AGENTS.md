# App style-entry conventions

`apps/kobato/src/styles/` owns the workspace's single surface Tailwind compilation. Every package owns only its own
`@source` partial; a surface runs exactly one Tailwind compile composing those partials via CSS `@import`.
`apps/kobato/tests/arch/tailwind-source-ownership.test.ts` pins the contract: no cross-package `@source`, partials carry
no `@import 'tailwindcss'`, no module imports a partial directly, and the workspace holds exactly one entry.

- `admin.css` is the workspace's one compile: `tailwindcss` over the design system's token and typeset sheets (the token
  sheet imported non-reference, so it is the document's single token emission), the two card partials —
  `@kobato/sdk/styles/cards.css` and `@kobato/inkling/styles/cards.css` — and the app-local admin partial, scanning the
  three route trees and `root.tsx`. The product-token chrome (`border-line`, `border-brand`, `ring-brand/40`) cannot be
  emitted from Inkling's own theme, which is why the workspace composes the partials; the comment editor's chrome is
  covered by the same scan. The public compilation is `apps/sayaka`'s.
- The admin partial (`src/ui/styles/admin.css`) scans `..` — the whole `src/ui` tree, the design system included — and
  holds unlayered host rules only: never a compilation entry (no `@import 'tailwindcss'`, no cascade-layer order, no
  design-sheet reference). It anchors the admin surface's theme-hook classes as declaration-free selectors so the
  linters see them (the real styles live in the typeset sheet and `inkling-editor.css`), and owns the admin-only named
  helpers that keep arbitrary values and inline styles out of the workspace (an `@theme` block with the grid templates
  and `@utility` helpers). A helper goes here when only the workspace uses it; shared tokens stay in the design system's
  `tailwind.css`. The `dark` variant stays design-system-owned: partials must not re-declare `@custom-variant`.
- `src/ui/styles/inkling-editor.css` is imported with Inkling's own `index.css` by `PageBodyEditor`: the page canvas
  uses `zoom: 2/3`, token/spacing bridges, and host-card token restores. Inkling owns its own preflight, dark variant,
  layer, utilities, and source scan — never import Inkling's sheet through another Tailwind compile and never scan
  Inkling sources (the one sanctioned surface scan of Inkling code is its `styles/cards.css`). Contracts:
  `tests/arch/editor-canvas-scope.test.ts`, `editor-host-card-tokens.test.ts`, `tailwind-source-ownership.test.ts`.
- Design-system partials are never imported `reference` — the token sheet and `typeset.css` emit into this compile.
  Product utilities use named theme tokens (`max-w-admin`, `text-admin-sm`), never `(--token)` arbitrary syntax
  (`tests/arch/tailwind-compile-contract.test.ts` compiles every entry for real).
- `root.tsx` imports `@/styles/admin.css` eagerly — the document's single global stylesheet. An overriding product rule
  wins the cascade on source order, never `!important`. Route modules and components import only `@/styles/admin.css` —
  never a cards partial, a design partial, or the editor sheet. Never add downstream package paths here — extend that
  package's own partial.
