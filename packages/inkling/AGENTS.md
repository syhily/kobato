# Inkling editor layer

## Overview

- `packages/inkling/src/` is kobato's rich-text editor (Lexical, React 19) over `@kobato/document`, the stored document
  model (the ARTICLE wire schemas are the contract floor's `@kobato/api/floor/lexical`). It owns the kobato host cards
  (`src/host-cards/`); the comment surface is the workspace's. It imports only `@kobato/api` (the contract floor),
  `@kobato/document`, and `@kobato/sdk` — never contracts beyond the floor, server, db, or an app.
- Public entry surfaces (`apps/kobato/tests/arch/package-dag.test.ts`): `@kobato/inkling/host-cards` (side-effect
  registration + image node + music base class), `@kobato/inkling/styles/*` (stylesheets by file, imported by hosts for
  their URL), `@kobato/inkling/register-card-decorate-adapter` (the side-effect module every host that renders cards
  imports — it registers the React decorate adapter exactly once), and the `./*` source wildcard the kobato app and the
  demo compose through. A new exports-map row is a deliberate public-surface decision. There is no React barrel: hosts
  import each name from its defining module; the host-facing API is single-sourced in `src/shared-exports.ts`.
- Composer: the Lexical EXTENSION API, not `LexicalComposer`. `InklingComposerBase` mounts `LexicalExtensionComposer`
  with the root extension; `contentEditable={null}` (RichTextPlugin owns the editable); decorators render through
  `ReactExtension`, so the root extension wires the `ErrorBoundary`. Composer-owned Providers wrap the composer itself —
  Providers under `children` are invisible to cards and nested editors. Freeze the extension per mount through a lazy
  `useState` initializer. `InklingHostComposer` is the composer a host mounts: it renders `InklingComposerBase` directly
  (nodes REQUIRED — no `DEFAULT_NODES` fallback, which would pull the full card set into every host's closure), reads
  locale and theme from the host context (`@kobato/sdk/context/InklingHostContext`, provided by the host), and takes
  `labels` as an explicit prop — the one place that binding lives, never a host copy.

## Commands

`pnpm run lint` (the root rule set covers tests), `pnpm test:inkling`, `pnpm run fmt`, `pnpm demo`.

## Style and naming

- `oxfmt`/`oxlint` are configured only at the kobato root — no inkling override. The package's `components.json` (and
  the one beside each card zone) is `@shadcn/lint`'s view of the package. `verbatimModuleSyntax` makes `import type`
  mandatory. A tsconfig edit that floods tests with `TS2339` means the lint type checker's cached program is stale —
  re-run `pnpm run lint` once.
- `hooks/` and `services/` at the source root are real editor-island layers (the root ban does not apply).
  `nodes/base/nodes/<card>/` mirrors upstream Lexical (the doubled `nodes/` is intentional). `$`-prefixed helpers are
  Lexical idioms; `.declaration.ts` is the card-declaration suffix. Six internal `index.ts` alias seams
  (`nodes/base/nodes/at-link`, `nodes/cards`, `markdown`, `html/clean-basic-html`, `html/renderer/transformers`,
  `utils`) are load-bearing module entries — keep them and import through them. No `utils/` module may runtime-import
  `nodes/` (except pure leaves under `nodes/base/utils/`), `components`, `hooks`, or `plugins`.

## Architecture

Glossary owned here: **card**, **card adjacency**, **card spec**, **card declaration**, **render target**, **host
card**, **artifact slot**, **render-time meta**.

- Layer order: `nodes/` is the model core; `components/` renders it, `plugins/` + `transforms/` mutate it, `context/`
  carries state, `hooks/` is React glue, `services/` the request machines, `host-cards/` the kobato assemblies. The
  React-free document model (base node classes, HTML + Markdown planes, headless, transforms) is `@kobato/document`'s —
  this package imports it through `@kobato/document/<path>` and never the reverse.
- Editor platform: `useEditorSurface` composes `useEditorBodyReset` (mount-time seed, `bodyKey` reseed, the registered
  editor instance, serialized `handleChange`) — the workspace page composer is its only consumer, never duplicate it in
  a host. `excludeBaseNodes` filters `EDITOR_BASE_NODES` by `getType`, honouring `{ replace }` pairs;
  `blockQuoteAsideCycle` is the composer-root Ctrl+Q capture. `loadInklingLabels(locale)` is the ONE sanctioned dynamic
  import of a kobato overlay label table — one chunk per locale, no static table import anywhere in the client
  (`apps/kobato/tests/arch/client-bundle.test.ts`); reading those tables off a consumer's root route is host glue.
- Card pipeline: cards collapse to declarations (`src/nodes/cards/*.declaration.ts`), assembled once per card; the
  `*Node.ts` files are type-only shims (behaviour sits on the declaration or the base class). Derived views go through
  `resolveCardFacts` (built-in first, host fallback); spec arrays live in the base node module (`as const satisfies`)
  and `CardSpecFieldMap` derives the shim's `__*` names, so renaming or retyping an entry is a compile error. Adding a
  card = a declaration plus the touch points in `src/nodes/cards/index.ts`; pins in
  `tests/unit/nodes/card-{cross-registry-consistency,declarations,layering-imports}.test.ts`.
- Decorate slot: `decorate()` goes through the React-free injection slot (`src/nodes/card-decorate-slot.ts`), which
  keeps headless React-free; the adapter is `src/nodes/decorate-card.tsx` and `registerCardDecorateAdapter()` overwrites
  it.
- Surfaces: node sets derive from `EDITOR_BASE_NODES`; plugins are two data lists (`CORE_PLUGINS` with `when`
  conditions, `DEFAULT_FEATURE_PLUGINS`), snapshot-pinned. A custom host surface wraps its top-level tree in exactly one
  `InklingSurface` inside an `InklingHostComposer` (nested card editors share the top-level undo stack and `onChange`).
  `alignment` defaults ON, `focusMode` defaults OFF (the host owns the toggle).
- Host cards: `defineCard` validates, assembles, registers, and stores the raw spec; `getHostCardNodes()` returns every
  registered class in registration order for `<InklingComposer nodes>`. Entry-local base classes come from
  `generateDecoratorNode` (a distinct class per dist entry). Labels use `labelKey` `host.<name>`, resolved as
  `menu.host.<name>.label` / `.desc`, with the spec text as fallback. The music card ships WITHOUT a picker — the admin
  editor registers one via `registerCardPicker`.
- Pick seam: host cards referencing host-owned entities declare `picker: { render, autoOpenOnInsert? }`. Dispatch rides
  the per-composer store by node KEY, never instance; `registerCardCommands` is the single write site; `open()` no-ops
  when not editable. One picker per node type, enforced both ways; `registerCardPicker` REJECTS `autoOpenOnInsert`; a
  pick from an insert merges into that history entry.
- Node families: the table family joins `EDITOR_BASE_NODES` after the link pair, its header policy single-sourced in
  `table-facts.ts`, one paragraph of inline content per cell. A footnote ref's visible text IS its 1-based citation
  index (`footnote-anchors.ts` owns the anchor id contract); indices sync in first-citation order and definitions stay
  one doc-end run; nested editors never get footnotes. Artifact slots stay opaque: `highlightedHtml` (Shiki) and
  `mathml`/`svg` (KaTeX) are host-filled on save, never in the browser (CSP), and the `code`/`language`/`tex` setters
  clear the slot on edit.
- Labels and word count: `src/labels/inkling-labels.ts` owns the closed flat table; `<InklingComposer labels>` merges a
  host override subset once. Word count is driven by `language` through `Intl.Segmenter`, with state in a
  per-top-level-editor `WordCountState` WeakMap keyed by counter instance — never globals; dedup is per callback. An
  unmodified backtick over a non-collapsed range formats the selection as inline code in one undo entry; collapsed
  selections, modifiers, Shift, and IME fall through.

## Documented tradeoffs

- Content typography is host-owned (`typeset typeset-post|typeset-comment`); the package's prose sheet keeps only card
  rhythm, nested-editor chrome variants, and the accent re-scope. `src/styles/index.css` is the package's complete
  Tailwind entry — consumers never add Inkling paths to their `@source`. The one sanctioned surface scan of Inkling code
  is `src/styles/cards.css`, the product-token partial whose other half (the token bridge and the shared card utilities)
  is the sdk's `@kobato/sdk/styles/cards.css`, imported first by every surface; the page canvas sheet is the workspace's
  `apps/kobato/src/ui/styles/inkling-editor.css`.
- Chrome is authored on the package's own token layer and Tailwind's scale — never an arbitrary value in JSX; host
  adapters bridge tokens (`--inkling-accent-color` ← `--brand`). The class-string maps in `src/themes/default.ts` and
  the headless card markup are persisted in `body_html`, so their values stay as written.
- Lazy runtimes keep the island chunk free of them: emoji-picker-react, markdown-it, CodeMirror, yjs/y-websocket
  (`fast-average-color` stays eager). Base node classes never reuse DOM global names (`Base*Node`). React Compiler runs
  on the layer.
- No client graph module re-exports the headless conversion modules (jsdom stays out of the client graph); the server
  bundle's document-model entry is `@kobato/document/headless`.

## Testing

Own Vitest project (`inkling-unit`, jsdom, globals off, vmThreads), built by the `inklingUnitProject` factory and
instantiated from `tests/vitest.config.ts`; the factory inlines `@testing-library/jest-dom` (`server.deps.inline`) —
keep that inline entry. Rendered-card specs need the decorate adapter (`tests/utils/test-editor.ts`); an unregistered
slot throws on first card render. See `tests/AGENTS.md`.
