# `@kobato/comments`

The comment surface (ADR-0012 §1): the Markdown comment editor (`src/CommentMarkdownEditor.tsx`), the read-only comment
content renderer (`src/CommentContentHtml.tsx`), the editor's pure Markdown helpers (`src/comment-markdown-insert.ts`,
`src/comment-body-helpers.ts`), the preview-fetch hook (`src/use-comment-preview.ts`), and the refcounted iOS viewport
lock (`src/viewport-zoom-lock.ts`). Private sdk package — never published; consumed by the workspace (`apps/kobato`) and
the public site (`apps/sayaka`) through `@kobato/comments/*`.

## Contract

- A comment body is a Markdown string on the wire (`@kobato/api`'s `commentBodySchema`); the server renders the HTML.
  This package holds no Lexical runtime: it imports no `@kobato/inkling` and no `@lexical/*` module (pinned by
  `apps/kobato/tests/arch/package-dag.test.ts`).
- `CommentMarkdownEditor` is a controlled editor: props `value: string`, `onChange(body: string)`, `disabled?`,
  `focusOnMount?`, `id?` (so a host `<label htmlFor>` works), `ariaLabel` (the host passes the localized string),
  `className?`, `rows?`. It renders a toolbar of lucide icon buttons that apply a Markdown action to the textarea's
  current selection and keep focus (`comment-markdown-insert.ts` is the pure model: `MARKDOWN_ACTIONS`,
  `applyMarkdownAction({ value, selectionStart, selectionEnd }, action)` — bold, italic, strikethrough, inline code,
  link, quote, unordered list, ordered list, fenced code block), the `<textarea>` (carrying the `data-comment-editor`
  hook hosts use to focus it), and a write / preview tab pair on the design-system Tabs primitive. Preview is on demand:
  opening the tab refreshes only when the body changed since the last preview, renders through `CommentContentHtml`, and
  a failure is toasted via `toastApiError` with a fallback to the write tab. Copy comes from the `public.comments.*`
  message ids through `useI18n()`.
- `use-comment-preview.ts` (`useCommentPreview(body, onError?)`) drives the preview: it calls
  `orpc.public.comments.preview` from `@kobato/api/browser/client` only when `refresh()` runs, and a refresh for a newer
  body supersedes an older in-flight one.
- `comment-body-helpers.ts` (`commentBodyPlainText(markdown)`) is the display-only Markdown-to-text stripper for
  excerpts and the blank check; `content` remains the render source.
- `CommentContentHtml` renders the stored `content` HTML through `@kobato/base/sanitize`'s `'comment'` preset.
- `viewport-zoom-lock.ts` is the refcounted iOS viewport lock (`acquireViewportZoomLock` / `releaseViewportZoomLock` /
  `isIosWebKit`) both apps' `useIosNoZoomOnFocus` hooks hold.
- `styles/comments.css` is the package's one product-token `@source` partial (scans `../src`), composed by the admin and
  public surface entries.

## Tests

`tests/unit/` mirrors `src/` and runs under the `comments-unit` Vitest project (`tests/vitest.config.ts`, jsdom,
vmThreads), built by the `commentsUnitProject` factory in `@kobato/test/projects/comments-unit.ts`. Tests import the
surface through its own `@kobato/comments/*` specifiers; the preview path is tested behind a mocked
`@kobato/api/browser/client` singleton, never a live fetch. Run with `pnpm test sdks/comments`.
