# `@kobato/document` — the stored document model

The stored body's model beneath the editor: the Lexical node classes, the HTML and Markdown serialization planes, the
card declarations the backend projects with, and the projection readers the backend and the editor share — so that
`@kobato/server` and `@kobato/db` reach a stored document without importing an editor. React-free at the runtime-closure
level: the package declares no runtime React dependency (`react` appears only as type-only imports), and nothing under
`src/` imports `@kobato/inkling` or `@kobato/sdk` (`apps/kobato/tests/arch/package-dag.test.ts`). Its one kobato
dependency is `@kobato/api` (the contract floor).

## Layout

- `headless/` — the entry layer the backend imports, through the sanctioned barrel `/headless` (the HTML and plain-text
  projections, the comment Markdown pair, `COMMENT_EDITOR_NODES`) and its modules: the save-pipeline readers (heading
  and image-path collectors, the server-filled artifact slots, the semantic-fingerprint equivalence), the comment
  Markdown profile, the one shared headless jsdom (`resolveHeadlessDom` / `withHeadlessDom`), and `cards/` (the
  host-card specs and render helpers the server projects with, incl. `musicPlayerFallbackHtml`).
- `nodes/` — the model core: the base Lexical nodes, the card declarations, commands, and facts, the React-free decorate
  injection slot the editor's adapter fills, and the projection node classes the backend renders with.
- `html/` and `markdown/` — the serialization planes; `transforms/` — the React-free transforms (autolink and kin; the
  editor's React `plugins/` stays in inkling); `utils/` — pure model helpers plus the load-bearing `utils/index.ts`
  alias seam; `types/` — `gallery.ts` and the host-integration configuration vocabulary (`CardConfig` and the settings
  interfaces, uploader and link-search shapes, `SnippetDataset`, `TelemetryHandler`) that the card declarations consume
  and the editor's React context provides.

The stored body's wire schemas are the contract floor's (`@kobato/api/floor/lexical` owns the ARTICLE zod schema, the
node whitelist, the dialect normalisation, the URL policy, and the COMMENT schema, node walk, and `toc`); the editor
imports them like every other consumer. The server's save/projection pipeline CONSUMES this model — the feed downgrade
and the defensive host-card substitution live server-side and import back into `/headless`, never the reverse.

## Comment Markdown profile

`headless/comment-markdown.ts`: `markdownToCommentState(markdown)` parses a comment body on a headless editor that
registers ONLY the trimmed comment node set (the base nodes minus headings, asides, and tables, plus `CodeBlockNode`; no
host cards) with the comment dialect transformers plus the multiline code fence, validates the result against the
floor's `commentEditorStateSchema`, and throws the schema's `ZodError` when the floor rejects it — reachable through the
list-depth limit (a five-level nested list parses fine but fails validation). Bare URLs still autolink, then every
produced `autolink` node is converted to a `link` node — the only link shape the stored data and the HTML projection
know. `commentStateToMarkdown(state)` applies the legacy-math downgrade first, then exports with the same transformers.

`markdownToCommentState` is ASYNC and needs a DOM: it resolves the shared headless jsdom and runs the import inside
`withHeadlessDom`, which installs the five globals Lexical's `exportDOM` path reads on `globalThis` for the duration of
a SYNCHRONOUS callback and restores the previous values — nothing asynchronous may run inside the callback (a card node
created by the import serializes its nested editor through `exportDOM`, which throws when Node has no DOM).
`commentStateToMarkdown` is synchronous and DOM-free. Newline semantics: a blank line separates paragraphs; a single
newline inside a paragraph imports as a `linebreak` node and exports as `\n`.

## Rules

- Imports `@kobato/api` only of kobato; never `@kobato/inkling`, `@kobato/sdk`, the server, or an app. The editor
  imports this package through `@kobato/document/<path>`; the backend and `@kobato/db` through
  `@kobato/document/headless*` and the projection readers only.
- Runtime-isomorphic outside the headless DOM seam: no `node:*` value imports except behind `resolveHeadlessDom` (jsdom
  is a devDependency, imported lazily so the client graph never carries it). The server bundle carries exactly one DOM
  implementation.
- The slug engine is the contract floor's `toSlug` (`@kobato/api/floor/utils/slug`): this package never slugifies on its
  own and never imports `pinyin-pro` (server-only romanisation, `apps/kobato/tests/arch/client-bundle.test.ts`). The
  export options and `collectLexicalHeadings` take a caller's `toSlug`; the engine alone drops Han, so a caller that
  persists heading ids injects a derivation.
- Six internal `index.ts` alias seams are load-bearing module entries (`nodes/base/nodes/at-link`, `nodes/cards`,
  `markdown`, `html/clean-basic-html`, `html/renderer/transformers`, `utils`) — keep them and import through them.
- A module that needs the editor (a React plugin, the decorate adapter, a host card's canvas) belongs in
  `@kobato/inkling`; a module the backend's save/projection pipeline needs belongs here.
- Tests mirror `src/` under `tests/unit/` in the `document-unit` project (jsdom, vmThreads). `tests/utils/lexical.ts` is
  the WORKSPACE-canonical Lexical document-model fixture — import it cross-package as
  `@kobato/document/tests/utils/lexical`. The wire schema's parity with a real serialized editor state is a runtime test
  here (`tests/unit/headless/equivalence.test.ts`). Tests that need the editor stay in `@kobato/inkling`. Ambient
  declarations for the untyped `markdown-it-*` plugins live in `types/index.d.ts`.
