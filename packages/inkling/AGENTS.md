# Inkling editor layer

## Overview

- `packages/inkling/src/` is kobato's rich-text editor (Lexical 0.53, React 19). It owns the stored document model's
  read side (`src/headless/`, React-free — the ARTICLE wire schemas themselves are the contract floor's
  `@kobato/api/floor/lexical`) and the kobato host cards (`src/host-cards/`); the comment surface lives in `@kobato/ui`
  (`packages/ui`, ADR-0012 §1). It imports only `@kobato/api` (the contract floor: `floor/{assets,i18n,lexical,utils}`)
  and `@kobato/base` (`distribution`, `lexical`) — never contracts, server, db, or web.
- Public entry surfaces (`apps/kobato/tests/arch/package-dag.test.ts`): `@kobato/inkling/headless` + per-file imports
  (`src/headless/`, React-free — the only editor surface `server`/`db` may use; the contract and `catalog` validate
  against the contract floor's `@kobato/api/floor/lexical` schemas instead, ADR-0012 §1), `@kobato/inkling/host-cards`
  (side-effect registration + image node + music base class), `@kobato/inkling/cards/*` (the rendered card family hosts
  mount — the music-player card and the `.aplayer[data-*]` hydration), `@kobato/inkling/styles/*` (the package's
  stylesheets by file — `index.css`, `cards.css` — imported by hosts for their URL),
  `@kobato/inkling/register-card-decorate-adapter` (the side-effect module every host that renders cards imports — it
  registers the React decorate adapter exactly once), and the `./*` source wildcard every other consumer composes
  through; the exact rows of the exports map are the structural entries only, and a new one is a deliberate
  public-surface decision. There is no React barrel: hosts import each name from its defining module.
- Composer: the Lexical EXTENSION API, not `LexicalComposer`. `InklingComposerBase` mounts `LexicalExtensionComposer`
  with the root extension from `src/components/inkling-root-extension.ts`; `contentEditable={null}` (RichTextPlugin owns
  the editable); decorators render through `ReactExtension`, so the root extension wires the `ErrorBoundary`.
  Composer-owned Providers wrap the composer itself — Providers under `children` are invisible to cards and nested
  editors. Freeze the extension per mount via a lazy `useState` initializer. `InklingHostComposer` is the composer a
  host mounts: it renders `InklingComposerBase` directly (nodes required — no `DEFAULT_NODES` fallback), reads locale
  and dark mode from inkling's own host context (`useInklingI18n` / `useInklingTheme` over `context/InklingHostContext`,
  provided by the host through `InklingHostProvider`) and takes `labels` as an explicit prop — the one place that
  binding lives, never a host copy.

## Essential commands

```bash
pnpm run lint        # oxlint: lint + type check (root config), also covers tests/inkling
pnpm test:inkling    # editor tests through the root Vitest config
pnpm run fmt
pnpm demo
```

## Code style

`oxfmt`/`oxlint` are configured only at the kobato root — the workspace's one rule set, no inkling override. The
package's `components.json` (and the one beside each card zone) is `@shadcn/lint`'s view of the package: `ui` →
`@kobato/inkling/components/ui`, theme `src/styles/index.css`. Single quotes, no semicolons, print width 120; Tailwind
scoped under `.inkling-lexical`. `verbatimModuleSyntax` makes `import type` mandatory. A tsconfig edit that floods tests
with `TS2339` means the lint type checker's cached program is stale — re-run `pnpm run lint` once.

## Directory and naming

- `hooks/` and `services/` at the source root are real editor-island layers (the root ban does not apply).
  `nodes/base/nodes/<card>/` mirrors upstream Lexical (the doubled `nodes/` is intentional). `$`-prefixed helpers are
  Lexical idioms; `.declaration.ts` is the card-declaration suffix; non-component modules are `kebab-case.ts`,
  components `PascalCase.tsx`.
- Six internal `index.ts` alias seams (`nodes/base/nodes/at-link`, `nodes/cards`, `markdown`, `html/clean-basic-html`,
  `html/renderer/transformers`, `utils`) are load-bearing module entries — keep them and import through them.
- `transforms/` is flat; `utils/` holds pure helpers plus `utils/draggable/` only; `services/` is the React-free
  request-machine layer.
- The host-facing API is single-sourced in `src/shared-exports.ts` — today that covers the editor platform a host
  consumes (`InklingHostComposer`, `useEditorSurface` (+ `useEditorBodyReset`), `excludeBaseNodes`,
  `blockQuoteAsideCycle`, `loadInklingLabels`) and the host-context surface (`InklingHostProvider`, `useInklingHost`,
  `useInklingI18n`, `useInklingTheme` with their types) a host provides and the cards read; import those names from
  their defining modules.

## Architecture

Glossary owned here: **card**, **card adjacency**, **card spec**, **card declaration**, **render target**, **host
card**, **artifact slot**, **render-time meta**.

### Internal layer order

`nodes/` is the model core; `components/` renders it, `plugins/` + `transforms/` mutate it, `context/` carries state,
`hooks/` is React glue, `services/` the machines, `html/` + `markdown/` the serialization planes, `headless/` the
React-free model, `host-cards/` the kobato assemblies, `cards/` the rendered card family hosts mount. `headless/` is the
one hard floor: React-free at the runtime-closure level (`tests/unit/headless/headless-boundary.test.ts`).

### Editor platform (`InklingHostComposer`, `hooks/`, `nodes/exclude-base-nodes.ts`, `labels/load-inkling-labels.ts`)

- `InklingHostComposer` is the host-facing composer: it renders `InklingComposerBase` directly — NOT the
  `InklingComposer` wrapper, whose `nodes` default (`DEFAULT_NODES`) would pull the full card set into every host's
  closure — and owns the host-context binding: `useInklingI18n().locale` drives `wordCountLanguage` and `emojiLocale`,
  `useInklingTheme().resolvedTheme` drives `darkMode`, and `labels` is an explicit prop. `nodes` stays REQUIRED on
  `InklingComposerBase`: omitting it fails typecheck, which is what keeps the card node set out of a host's closure. The
  workspace page composer mounts it; a host never re-implements the binding.
- `useEditorSurface` composes `useEditorBodyReset`: the mount-time seed (`prepareSeed`), the `bodyKey` reseed, the
  `registerAPI` editor instance, and the serialized `handleChange`. The workspace page composer is its only consumer —
  never duplicate it in a host.
- `excludeBaseNodes` (`nodes/exclude-base-nodes.ts`, beside the node sets) filters `EDITOR_BASE_NODES` by `getType`,
  honouring `{ replace }` pairs; `blockQuoteAsideCycle` (`hooks/`) is the composer-root Ctrl+Q capture the page editor
  mounts.
- `loadInklingLabels(locale)` is the ONE sanctioned dynamic import of a kobato overlay table
  (`@kobato/api/floor/i18n/inkling-labels/<locale>`): one chunk per locale, no static table import anywhere in the
  client (`apps/kobato/tests/arch/client-bundle.test.ts`). Reading the same tables off a consumer's root route is host
  glue and lives in the host (`apps/kobato/src/ui/shared/use-inkling-labels`).

### Card pipeline

- Cards collapse to declarations (`src/nodes/cards/*.declaration.ts`); `assembleCardNodeOnce` assembles the class once
  per card; `CARD_WRAPPER_NODES` derives from `CARD_DECLARATIONS`.
- `src/nodes/*Node.ts` are type-only shims (assembled class, its `<X>NodeInstance` instance type, `$is*`, dataset type).
  Behaviour sits on the declaration (menu/insert/markdown) or the base class; nested-editor/transient specs adopt via
  class statics.
- Derived views go through `resolveCardFacts` (`src/nodes/cards/card-facts.ts`, built-in first, host fallback):
  `card-commands.ts` (exhaustive by node type), menu/drag-icon registries, decorate targets, and the fence payload
  table. Spec arrays live in the base node module (`as const satisfies`); `CardSpecFieldMap` derives the shim's `__*`
  names — renaming or retyping an entry is a compile error.
- Adding a card = a declaration plus the touch points in `src/nodes/cards/index.ts` (render export, command constant,
  labels keys, fence payload). Pins:
  `tests/unit/nodes/card-{cross-registry-consistency,declarations,layering-imports}.test.ts`.

### Decorate slot

`decorate()` goes through the injection slot: `src/nodes/card-decorate-slot.ts` (react-free) owns `registerCardDecorate`
/ `decorateCardNode`; `assemble-card-node.ts` delegates to it; the adapter is `src/nodes/decorate-card.tsx`, keeping
headless React-free. `registerCardDecorateAdapter()` overwrites the slot; `src/register-card-decorate-adapter.ts` calls
it at module scope, and every host that renders cards imports that module for its side effect.

### Editor surfaces

- Node sets derive from `EDITOR_BASE_NODES`; plugins are two data lists (`CORE_PLUGINS` with `when` conditions,
  `DEFAULT_FEATURE_PLUGINS`), snapshot-pinned by `tests/unit/plugins/derived-feature-plugin-sets.test.ts`.
- A custom host surface wraps its top-level tree in exactly one `InklingSurface` inside an `InklingHostComposer` (nested
  card editors share the top-level undo stack and `onChange`).
- `alignment` defaults ON for the article surface; `focusMode` defaults OFF (host owns the toggle); IME composition
  protection is the update-scan seam's composing skip.

### Document model (`src/headless/`)

React-free by construction. The stored body's wire schemas are the floor's, not the editor's (ADR-0012 §1):
`@kobato/api/floor/lexical` owns the ARTICLE zod schema, the node whitelist, the dialect normalisation, the URL policy,
and the stored heading shape; `@kobato/base/lexical` keeps the COMMENT schema, the node walk, and `toc` — and Inkling
imports them like every other consumer. What stays here is the editor's own read side: the save-pipeline readers
(`collect`, `artifacts`, `equivalence`) and `cards/` (host-card specs + render helpers, incl.
`musicPlayerFallbackHtml`). The server's save/projection pipeline CONSUMES this model; the feed downgrade + defensive
host-card substitution live server-side (`packages/server/src/infra/lexical/projection-state.ts`) and import back into
`/headless` — never the reverse.

`headless/comment-markdown.ts` is the comment Markdown profile: `markdownToCommentState(markdown)` parses a comment body
on a headless editor that registers ONLY the trimmed comment node set (`markdown/comment-nodes` — the base nodes minus
headings, asides, and tables, plus `CodeBlockNode`; no host cards, no card registry) with the comment dialect
transformers (`markdown/comment-transformers`) plus the multiline code fence (`markdown/code-fence-transformer`, shared
with `markdown/round-trip`), then validates the result against the floor's `commentEditorStateSchema` and throws the
schema's `ZodError` when the floor rejects it — reachable through the list-depth limit (`COMMENT_LIST_MAX_DEPTH` = 4: a
five-level nested list parses fine but fails validation). Bare URLs still autolink: the import registers
`registerAutoLink` with the shared matchers (`transforms/autolink` — `INKLING_AUTOLINK_MATCHERS`, `AUTOLINK_SEPARATOR`,
`autolinkUrl`; `transforms/` is the React-free layer the headless closure may import, `plugins/` is the React layer)
around the import update, then converts every produced `autolink` node to a `link` node — the only link shape the stored
data and the HTML projection know. `commentStateToMarkdown(state)` applies the legacy-math downgrade
(`markdown/comment-legacy-math`) first, then exports with the same transformers. `markdownToCommentState` is async: it
resolves the shared headless jsdom through `resolveHeadlessDom` (`html/headless-dom`) and runs the import inside
`withHeadlessDom`, which installs the five globals Lexical's `exportDOM` path reads (`window`, `document`, `DOMParser`,
`MutationObserver`, `getComputedStyle`) on `globalThis` for the duration of a SYNCHRONOUS callback and restores the
previous values — nothing asynchronous may run inside the callback. The DOM is needed because a card node created by the
import (this profile's fenced-code block) serializes its nested editor through `exportDOM` (`exportJSON` →
`serializeNestedEditorHtml` → `$generateHtmlFromNodes` → `document.createElement`), which throws when Node has no DOM.
`commentStateToMarkdown` is synchronous and DOM-free — a parsed state carries no nested editor and the markdown export
is pure model-to-text, proven with the five DOM globals stubbed out in
`packages/server/tests/unit/server/domains/comments/services/comment-body.test.ts`. Both functions and
`COMMENT_EDITOR_NODES` are re-exported from the `/headless` barrel; the server's comment canonicalizer and legacy-row
seam consume them, and `apps/kobato/tests/arch/lexical-node-whitelist.test.ts` derives the comment node manifest from
`COMMENT_EDITOR_NODES`. Newline semantics: a blank line separates paragraphs, a single newline inside a paragraph
imports as a `linebreak` node and exports as `\n` (`tests/unit/headless/comment-markdown.test.ts` — inkling's own suite
runs under jsdom, where `resolveHeadlessDom` returns the ambient window; the Node jsdom path is exercised by the
server-unit `packages/server/tests/unit/server/domains/comments/services/comment-body.test.ts` fenced-code resolve test
and `canonicalize.test.ts`'s fenced-code cases).

### Comment surface — `@kobato/ui` (`packages/ui`, ADR-0012 §1)

The comment surface lives in kobato's own front-end package `@kobato/ui`; its editor is Markdown-based (a toolbar
textarea plus a preview tab backed by the public `comments.preview` procedure), and sayaka's public comment editor is
its own fork of it under `apps/sayaka/src/ui/comments/`. What this package still shares with it is the headless comment
Markdown profile described under "Document model" (`markdown/comment-nodes`, `markdown/comment-transformers`): the
trimmed comment node set and the comment dialect transformers the server's canonicalizer runs.

### Host cards (`src/host-cards/`)

- The kobato assemblies: `music-player.tsx`, `solution.tsx`, `two-column.tsx` (entry-local base classes via
  `generateDecoratorNode` — a DISTINCT class per dist entry), `kobato-image-node.tsx`, `menu-matches.ts`, and the
  load-bearing `index.ts` (registers every card at module scope). Card chrome i18n reads `admin.editor.cards.*` through
  inkling's own `useInklingI18n()`.
- The music card ships WITHOUT a picker — the dialog is host data flow; the admin editor registers it via
  `registerCardPicker(MUSIC_PLAYER_NODE_TYPE, ...)` in `apps/kobato/src/ui/editor/music-card-picker.tsx`.
- `defineCard` (`src/nodes/cards/host-cards.ts`) validates, assembles, registers, and stores the raw spec
  (`host-card-registry.ts`). Type preservation: `CardSpecFieldMap`/`CardSpecAccessorMap`; base classes carry the spec
  fields as `declare` class fields (no interface merging).
- `getHostCardNodes()` returns every registered class in registration order — hosts spread it into
  `<InklingComposer nodes>`. Labels: host entries use `labelKey` `host.<name>`, resolved as `menu.host.<name>.label`/
  `.desc` through `<InklingComposer labels>`; spec text is the fallback.

### Cards (`src/cards/`)

The rendered card family hosts mount outside the editor: `cards/music-player/` (the `MusicPlayerCard`, `LyricsPanel`,
`ScrubBar`, the LRC parser, and `format-time`) plus `cards/use-music-playback.ts` (the playback hook) and
`cards/use-music-players.tsx` (the projected-body hydration hook that mounts `MusicPlayerCard` onto `.aplayer[data-*]`
mount points over `safeMediaSrc`-gated URLs, re-providing the host context into each detached root). Its paused skeleton
stays structurally identical to the headless `musicPlayerFallbackHtml` — pinned by
`tests/unit/cards/music-player/music-player.test.tsx` (`diffHtmlStructures`). The family reads the host context
(`useInklingI18n`, `useMediaQuery` from `src/hooks/`); it never imports `@kobato/ui`. The same card is what the
`host-cards` music canvas renders and what sayaka's detail bodies hydrate.

### Pick seam

- Host cards referencing host-owned entities declare `picker: { render, autoOpenOnInsert? }` — host code. Dispatch rides
  the per-composer store (`card-picker-store.ts`): `useCardPicker().open(nodeKey)` or INSERT_CARD_COMMAND's `openPicker`
  flag; `registerCardCommands` is the single write site. Command channel only; `open()` no-ops when not editable. One
  picker per node type, enforced both ways; `registerCardPicker` REJECTS `autoOpenOnInsert`. Requests cross by node KEY,
  never instance; `fromInsert` merges the pick into the insert's history entry (`HISTORY_MERGE_TAG`). The registry field
  is type-only React, so headless stays free of the seam.

### Node families

- Node-coupled modules sit with consumers, not in `utils/`. No `utils/` module may runtime-import `nodes/` (except pure
  leaves under `nodes/base/utils/`), `components`, `hooks`, or `plugins`
  (`tests/unit/utils/utils-import-guard.test.ts`).
- Table family (`src/nodes/table/`): `INKLING_TABLE_NODES` joins `EDITOR_BASE_NODES` after the link pair; header policy
  single-sourced in `table-facts.ts`; the cell guard allows one paragraph of inline content per cell.
- Footnote pair: `FootnoteRefNode`'s visible text IS the 1-based citation index; `footnote-anchors.ts` owns the
  `user-content-fn(N)`/`user-content-fnref(N)` contract; `$syncFootnoteIndices` (first-citation order) + the RootNode
  transform keep definitions one doc-end run; nested editors never get footnotes.
- Artifact slots stay opaque: `highlightedHtml` (Shiki) and `mathml`/`svg` (KaTeX) are host-filled on save (never in the
  browser, CSP); the `code`/`language`/`tex` setters clear the slot on edit.

### Labels and word counting

- `src/labels/inkling-labels.ts` owns the closed flat table; `<InklingComposer labels>` merges a host override subset
  once; `DEFAULT_LABELS` and its types export from `src/shared-exports.ts`. The kobato overlay tables arrive per locale
  through `loadInklingLabels` (see "Editor platform").
- Word count: `language` drives `Intl.Segmenter`; state lives in a per-TOP-LEVEL-editor `WordCountState` WeakMap keyed
  by COUNTER INSTANCE identity — never globals; dedup is PER CALLBACK.
- Backtick chord: an unmodified backtick over a non-collapsed range dispatches `FORMAT_TEXT_COMMAND 'code'` (one undo
  entry); collapsed, modifiers, Shift, and IME fall through.

## Documented tradeoffs

- Content typography is host-owned (`typeset typeset-post|typeset-comment`); `src/styles/components/inkling-prose.css`
  keeps only card rhythm, nested-editor chrome variants, and the accent re-scope.
- `src/styles/index.css` is the package's complete Tailwind entry; consumers never add Inkling paths to their `@source`.
  The one sanctioned surface scan of Inkling code is `src/styles/cards.css` — Inkling's own product-token partial,
  composed by every surface entry: it scans the rendered cards (`../cards`), the headless card markup, and the host
  cards, whose product-token chrome (`border-line`, `border-brand`, `ring-brand/40`) has no theme token in Inkling's own
  compile; the comment surface needs no equivalent partial — its editor chrome is covered by `@kobato/ui`'s own `ui.css`
  scan of the package's sources. The page canvas sheet is the workspace's
  `apps/kobato/src/ui/styles/inkling-editor.css`.
- `src/styles/components/inkling-lexical.css` anchors the editor's host-hook classes (`.placeholder`,
  `.inkling-footnote-definition*`) as declaration-free selectors so `tailwindcss/no-unknown-classes` sees them; chrome
  styling stays on utilities.
- Chrome is authored on the package's own token layer (`src/styles/index.css`: the `grey-*`, `green-*`, `blue-*` …
  scales, `spacing-hairline`, the shadow tokens) and Tailwind's scale — never an arbitrary value in JSX; web's host
  adapters bridge tokens (`--inkling-accent-color` ← `--brand`). The class-string maps in `src/themes/default.ts` and
  `src/headless/cards/*` sit outside `no-arbitrary-values`'s JSX inspection, and headless card classes are persisted in
  `body_html`, so their values stay as written.
- `@kobato/inkling/headless` is the server bundle's ONLY editor import; the host-facing shared contract is
  single-sourced in `src/shared-exports.ts` — add shared names there. Headless bypasses `shared-exports`, and no client
  graph module re-exports the headless conversion modules (jsdom stays out of the client graph). `version` reads
  `__APP_VERSION__`.
- Lazy runtimes keep the island chunk free of them: emoji-picker-react (`EmojiPickerPlugin` mounts lazily in
  `InklingCaptionEditor`/`InklingNestedEditor`; datasets ride lazy chunks via
  `src/plugins/behaviour/emoji-datasets.ts`), markdown-it, CodeMirror, yjs/y-websocket (`fast-average-color` stays
  eager).
- Base node classes never reuse DOM global names (`Base*Node`). React Compiler runs on the layer.
- The headless HTML API lazily imports jsdom only behind `src/html/headless-dom.ts`; `lexicalStateToHtml` owns the
  render recipe. No second jsdom importer. The same module serves the comment Markdown profile its DOM:
  `resolveHeadlessDom` caches one jsdom instance, and `withHeadlessDom` installs its window on `globalThis` for the
  synchronous Lexical export path, so the server bundle carries exactly one DOM implementation.

## Testing

Own vitest project (`inkling-unit`, jsdom, globals off, vmThreads), built by the `inklingUnitProject` factory
(`@kobato/test/projects/inkling-unit.ts`) and instantiated from `tests/vitest.config.ts`; the factory inlines
`@testing-library/jest-dom` (`server.deps.inline`) — keep that inline entry. Rendered-card specs need the decorate
adapter (`tests/utils/test-editor.ts`); an unregistered slot throws on first card render. See `tests/AGENTS.md`.
