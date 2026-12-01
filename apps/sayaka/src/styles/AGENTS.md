# Sayaka style-entry conventions

`apps/sayaka/src/styles/` owns sayaka's single surface Tailwind compilation: `public.css` composes the forked design
partials (`../ui/design/styles/tokens.css` — the token sheet, imported non-reference because this one compile is the
only token emission on the public document — and `../ui/design/styles/typeset.css`, the content typography),
`@kobato/inkling/styles/cards.css`, the local ui partial (`../ui/styles/public.css`, which owns the `@source '..'` scan
of the whole `src/ui` tree — the forked design, document, notifications, and comment sources included — and anchors the
public surface's theme-hook classes as declaration-free selectors: `.comment-content`, `.comment-list`, `.font-number`,
`.font-theme`, `.kobato-comment-editor`, `.list-top-pushes`, `.navigation`, `.text-link`), and the local `cursors.css`,
scanning `routes`, `root.tsx`, `document`, `rum`, and `route-warmup`. The same ownership contract as
`apps/kobato/src/styles/AGENTS.md` applies: one compile per surface, partials own their `@source`, and route modules
import only `@/styles/public.css` — never cards.css or a design partial. Sayaka imports no `@kobato/ui` stylesheet: its
tokens, typeset, base-defaults, and dark variant are its own copies under `src/ui/design/styles/`. The compile contract
pins this surface's exact scan set and `source(none)` root, the resolution of every `var()` reference the public
document loads, and the base border default following the sheet's preflight
(`apps/kobato/tests/arch/tailwind-compile-contract.test.ts`).
