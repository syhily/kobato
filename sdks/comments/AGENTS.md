# `@kobato/comments`

The comment surface (ADR-0012 §4): the public comment composer (`src/CommentBodyEditor.tsx` behind
`src/LazyCommentBodyEditor.tsx`), the read-only comment content renderer (`src/CommentContentHtml.tsx`), the comment
editor's trimmed node set and markdown dialect (`src/editor/`), and the shared comment helpers
(`src/comment-body-helpers.ts`, `src/viewport-zoom-lock.ts`). Private sdk package — never published; consumed by the
workspace (`apps/kobato`) and the public site (`apps/sayaka`) through `@kobato/comments/*`.

## Contract

- Imports Inkling ONLY through the lean public entries (`@kobato/inkling/host-composer`, `/surface`,
  `/use-editor-surface`, `/block-quote-aside-cycle`, `/load-inkling-labels`, `/labels`, `/base-nodes`,
  `/exclude-base-nodes`, `/code-block-node`, `/code-block-transformer`, `/lazy-paste-dialect`, `/transformers-core`,
  `/cardless-core-plugins`, `/decorate-code-block-card`) — never the `@kobato/inkling` barrel, never a deep
  `@kobato/inkling/<path>` import.
- The composer beside the floor's comment schema (`@kobato/base/lexical/comment-schema`): `CommentBodyEditor` wraps
  `InklingHostComposer` + `InklingSurface` with the trimmed node set (`editor/comment-editor-nodes` =
  `excludeBaseNodes(EDITOR_BASE_NODES, …)` + `CodeBlockNode`), the markdown transformers filtered to that node set
  (`editor/comment-markdown-transformers`), the legacy-math downgrade (`editor/comment-legacy-math`, applied to the
  seed), `corePlugins={CARDLESS_CORE_PLUGINS}`, `isEmojiEnabled={false}`, `codeEditor="plain"`, no snippets, no drag.
  `COMMENT_EDITOR_NODES` stays free of `math` / `math-inline` (`apps/kobato/tests/arch/lexical-node-whitelist.test.ts`).
  The module registers the code-block-only decorate fallback (`registerCodeBlockDecorateFallback`) at its top level, so
  the surface renders its code blocks without the inkling barrel; the barrel's full adapter, when loaded, wins
  (`tests/unit/CommentBodyEditor.cards.test.tsx`).
- The composer mounts no card menus/pickers, no emoji picker, and no collab runtime. The pinned static closure of the
  lazy chunk (marker `kobato-comment-editor`) is enforced by `apps/kobato/tests/arch/comment-closure.test.ts` — keep it
  green.
- Locale and dark mode arrive through `InklingHostComposer` (as the host cards do); labels arrive as the `labels` prop
  or through `loadInklingLabels` — never from route data. `CommentBodyEditor` is reached only through
  `LazyCommentBodyEditor` (placeholder, hover prefetch, `eager` / `focusOnMount`, the iOS zoom lock around the focus
  handoff, an optional host `labels` table that spares the chunk and wins over a table the chunk loaded).
  `warmCommentEditorChunks(locale)` is the hover prefetch hosts call from an action row.
- `CommentContentHtml` renders the stored `content` HTML through `@kobato/base/sanitize`'s `'comment'` preset;
  `comment-body-helpers` is the plain-text reader (`commentBodyPlainText`).
- `viewport-zoom-lock.ts` is the refcounted iOS viewport lock (`acquireViewportZoomLock` / `releaseViewportZoomLock` /
  `isIosWebKit`) both apps' `useIosNoZoomOnFocus` hooks and the composer hold.
- `styles/comments.css` is the package's one product-token `@source` partial (scans `../src`), composed by the admin and
  public surface entries; `styles/comment-editor.css` is the comment canvas sheet (no zoom — zoom breaks contenteditable
  IME painting) imported by `CommentBodyEditor.tsx` itself.

## Tests

`tests/unit/` mirrors `src/` and runs under the `comments-unit` Vitest project (`tests/vitest.config.ts`, jsdom,
vmThreads), built by the `commentsUnitProject` factory in `@kobato/test/projects/comments-unit.ts`. Tests import the
surface through its own `@kobato/comments/*` specifiers and Inkling through the public lean entries; a props-binding
test mocks `@kobato/inkling/host-composer` / `@kobato/inkling/surface` rather than mounting a live editor. The
card-rendering spec (`tests/unit/CommentBodyEditor.cards.test.tsx`) mounts the live composer and must NOT import
`@kobato/inkling/tests/utils/test-editor.ts` — that helper's top-level `registerCardDecorateAdapter()` would mask the
entry's own fallback registration. `tests/unit/editor/comment-profile-parity.test.ts` pins that the comment Markdown
profile in `@kobato/inkling/headless` (`markdownToCommentState` / `commentStateToMarkdown`, with its node and
transformer lists) stays equal to this package's `editor/comment-editor-nodes` and
`editor/comment-markdown-transformers`. Run with `pnpm test sdks/comments`.
