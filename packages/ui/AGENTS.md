# UI module conventions

`@kobato/ui` is kobato's own admin front-end package (ADR-0012 §3): design tokens, base styles, shadcn/Base UI
primitives, static icons, theme and i18n providers, the document shell, the shared document modules (settings contexts,
locale sync, chunk recovery, `BrandLogo`, `Image`), generic presentation hooks, the wire features the workspace renders
that call the contract — the notifications family, `use-logout`, `toast-api-error` — and the workspace's cross-domain
reuse modules (the `list/`, `filter-bar/`, `image-edit/`, and `form/` component families with their hooks
`use-filter-pills`, `use-admin-infinite-list`, `use-file-upload`, `use-errored-src`, and the `sortable` dnd adapter).
Its consumers are the workspace (`apps/kobato`) and the Inkling demo; sayaka forks the modules it renders into
`apps/sayaka/src/ui` and imports nothing from here — the only UI kobato's two front-ends share is inkling's cards. It
imports `@kobato/api`, the floor package, `@kobato/inkling` (the one host bridge), and React Router where a feature
needs it; it never imports an app or the workspace (`apps/kobato/tests/arch/web-direction.test.ts`), and never
`@kobato/server` / `@kobato/db`. A procedure-calling hook that imports no UI package, no message copy, and no route data
is not a ui module but the contract's own, under `@kobato/api/browser` (ADR-0011 §3,
`apps/kobato/tests/arch/base-react-free.test.ts`).

- `styles/` owns the generic token, typeset, and dark-variant partials plus `ui.css`, the package's own compilation
  entry, which scans every ui source — the wire features (`components/notifications/`, `lib/use-logout.ts`,
  `lib/toast-api-error.ts`) and the comment surface (`components/CommentMarkdownEditor.tsx`,
  `components/CommentContentHtml.tsx`) included — so the consuming surfaces need no feature-scan partial
  (`src/styles/AGENTS.md`, `apps/kobato/tests/arch/tailwind-source-ownership.test.ts`).
- `components/` contains reusable primitives, not product screens or domain orchestration; a component file never
  defines or exports a hook — a context/hook pair lives in `lib/`. A design-system primitive takes no `className` from
  its callers (`shadcn/no-restyle`): appearance and spacing are role-named props (`size`, `variant`, `block`, `radius`,
  …) composed through `cva`, and a caller's layout class goes on a wrapper element.
- `components/document-shell/` is the document shell the workspace root mounts (`DocumentShell` renders `<html>`:
  language, theme class, font style variables, font links, preconnects, `I18nProvider`, `ChunkReloadOverlay`, and the
  `head` / `bodyEnd` slots the app fills with React Router's `Meta`/`Links`/`Scripts` and its own document scripts;
  `DocumentProviders` mounts the shared provider stack — `ThemeProvider` → `BlogSettingsProvider` → `LazyMotionConfig` →
  `LocaleSyncProvider` — reading the facts from the shell's context; `document-head.ts` is the pure head planner). The
  app's root `Layout` maps its loader data to `DocumentFacts` (`lib/document-facts-context`) — the shell never sees
  `content.bootstrap`'s DTO.
- `components/InklingHostBridge.tsx` is the one sanctioned inkling touch: it reads this package's `useI18n()` /
  `useTheme()` and provides inkling's own host context (`@kobato/inkling/context/InklingHostContext`) to a subtree, so
  the editor and the cards render without importing ui. The music-player family the bridge feeds lives in
  `@kobato/inkling/cards/*`; SSR fallback parity stays pinned consumer-side.
- `components/notifications/` is the notifications family the workspace renders: the drawer, its lazy mount and chunk
  warm-up (`LazyNotificationsDrawer`), the badge, the list and detail panes, the compose dialog, and
  `notification-meta.ts`. Every procedure call goes through `orpcQuery.public.notifications.*` or the frozen
  `admin.notifications.*` set (`apps/sayaka/tests/arch/frozen-admin-set.test.ts`); the data hooks the family shares are
  the contract's own (`@kobato/api/browser/use-notifications`).
- The workspace reuse families — the cross-domain admin building blocks the workspace features compose. They are
  admin-only: sayaka forks none of them and imports no `@kobato/ui` at all
  (`apps/sayaka/tests/arch/import-boundary.test.ts`). Only the `image-edit/` family calls admin procedures outside the
  frozen first-party admin set (`UploadImageDialog` over `admin.images.upload`) — it is the scan's sole exemption:
  - `components/list/` — the admin list-page scaffolding: `AdminListPage` (the compound page layout: header, toolbar,
    body, page navigation, filter field), `AdminPagination` (over `components/pagination` and `lib/pagination`), and
    `AdminInfiniteListFooter` (the loading/exhausted tail). `lib/use-admin-infinite-list.ts` is the offset-paging
    infinite-query adapter behind the footer's sentinel (`lib/use-infinite-scroll-sentinel`).
  - `components/filter-bar/` — the filter-pill bar: `FilterPillBar`, `pill`, `add-button`, `editors`,
    `date-single-editor`, `calendar-picker`, `option-list`, with the family's pure helpers beside the components
    (`types.ts` — the `FilterFieldSpec` vocabulary, `filter-pills-reducer.ts`, `date-filter.ts`, `text-filter.ts`,
    `status-fields.ts`). `lib/use-filter-pills.ts` is the reducer-driving hook a domain's `filter-fields.ts` plugs its
    descriptors into.
  - `components/image-edit/` — `UploadImageDialog` (typed-oRPC upload over `admin.images.upload` with the lazily loaded
    `ImageEditorCanvas` crop/rotate/encode step), `CoverInputRow` (the cover-field row mounting the dialog), and
    `lib/use-errored-src.ts` (the broken-preview latch).
  - `components/form/` — `LabelledCheckbox`, `LabelledRadio` (+ `LabelledRadioCard`): the labelled control rows.
  - `components/ConfirmDialog.tsx` (the alert-dialog confirm over a `ConfirmState`) and
    `components/SearchShortcutHint.tsx` (the ⌘K/Ctrl K hint, hydration-safe through `react-dom`'s `browser` partial).
  - `lib/sortable.tsx` — the dnd-list adapter (`useSortableRow`, `useSortableSensors`, `resolveSortableMove`,
    `sortableIndexOf`, the `SortableDragHandle` chrome; destructure the hook result — member access trips the
    react-compiler ref heuristic). `useSortableRow` returns `motion` (dnd-kit's raw transform and transition) and
    `motionProps`: a row spreads `motionProps` — a `data-sortable-motion` attribute, present only while dnd-kit supplies
    motion — and builds its `--sortable-transform` / `--sortable-transition` custom-property style literal locally; the
    unlayered rule in `styles/tailwind.css` consumes them, so a sortable row never writes `transform` or `transition`
    inline. It lives in `lib/` although it exports one component because the module is the dnd adapter family, not a
    primitive. `lib/mask.ts` is the IP/UA display masker; `lib/use-file-upload.ts` owns file/field guards, typed-oRPC
    submission, error unwrap, and toast choreography — never hand-roll a fetch upload.
- The comment surface (ADR-0012 §1): `components/CommentMarkdownEditor.tsx` is the Markdown comment editor — a
  controlled editor (props `value`, `onChange`, `disabled?`, `focusOnMount?`, `id?` so a host `<label htmlFor>` works,
  `ariaLabel`, `className?`, `rows?`) rendering a toolbar of lucide icon buttons that apply a Markdown action to the
  textarea's current selection and keep focus (`lib/comment-markdown-insert.ts` is the pure model — `MARKDOWN_ACTIONS`,
  `applyMarkdownAction({ value, selectionStart, selectionEnd }, action)`: bold, italic, strikethrough, inline code,
  link, quote, unordered list, ordered list, fenced code block), the `<textarea>` (carrying the `data-comment-editor`
  hook hosts use to focus it), and a write / preview tab pair on the design-system Tabs primitive. A comment body is a
  Markdown string on the wire (`@kobato/api`'s `commentBodySchema`); the server renders the HTML — this package holds no
  Lexical runtime and imports no `@kobato/inkling` and no `@lexical/*` module. Preview is on demand: opening the tab
  refreshes only when the body changed since the last preview, renders through `components/CommentContentHtml.tsx` (the
  stored `content` HTML through `@kobato/base/sanitize`'s `'comment'` preset), and a failure is toasted via
  `toastApiError` with a fallback to the write tab. `lib/use-comment-preview.ts` (`useCommentPreview(body, onError?)`)
  drives the preview over `orpc.public.comments.preview` — a refresh for a newer body supersedes an older in-flight one.
  `lib/comment-body-helpers.ts` (`commentBodyPlainText(markdown)`) is the display-only Markdown-to-text stripper for
  excerpts and the blank check; `content` remains the render source. Sayaka's public comment editor is its own fork of
  these modules under `apps/sayaka/src/ui/comments/`. Their tests live with every other ui test under
  `tests/unit/components/` and `tests/unit/lib/` (`ui-unit`).
- `components/BrandLogo.tsx` (the light/dark logo pair, used by the workspace auth screens and the shell's reload
  overlay — sayaka's header renders its own fork) and `components/Image.tsx` (transformed remote images over the
  settings asset host, with `lib/use-image-loaded.ts` and `lib/use-thumbhash-bg.ts`) are the shared document modules.
- `lib/toast-api-error.ts` — `toastApiError` / `onMutationError`: sonner toast copy by message id over API errors.
- `lib/use-logout.ts` — the logout over `account.auth.logout`; the CSRF token comes from the document shell
  (`useDocumentCsrfToken`), never from React Router.
- `lib/document-facts-context.tsx` declares `DocumentFacts` (structural: locale, messages, revision, theme, fonts,
  settings bundle, `nowIso`, CSRF token, label payload), `DocumentFactsProvider`, and `useDocumentFacts()` (throws
  outside the shell). The facts hooks shared modules use instead of reading a route: `lib/use-document-clock.ts`
  (`nowIso`, the hydration-safe document clock), `lib/use-document-csrf-token.ts`, `lib/use-document-labels.ts`. No
  module here reads React Router's `useRouteLoaderData` — root route data reaches the package only as document facts
  through the shell the workspace root mounts (`apps/kobato/tests/arch/web-direction.test.ts`).
- `lib/viewport-zoom-lock.ts` — the refcounted iOS viewport lock (`acquireViewportZoomLock` / `releaseViewportZoomLock`
  / `isIosWebKit`) the workspace's `useIosNoZoomOnFocus` hook holds; sayaka's hook holds its own forked copy.
- `lib/blog-settings-context.tsx` — one context per settings section (never one bundle context); adding a section =
  create the context and register it in `SECTION_CONTEXTS_ANY`.
- `lib/LocaleSyncProvider.tsx` with its transport `lib/locale-sync.ts` — the cross-tab locale announcement: a
  `BroadcastChannel` notice, not state; peers flush their dirty cards through the registered host and reload, every
  other document shows a localized Reload notice. A missing/blocked API degrades to a no-op.
- `lib/chunk-error.ts` (`isChunkLoadError`), `lib/chunk-reload.ts` (the reload store: listeners, the once-per-document
  guard, the `sessionStorage` cooldown), and `components/ChunkReloadOverlay.tsx` (subscribes to the store) are the
  chunk-recovery family the workspace's `use-chunk-error-recovery` drives; sayaka's fork drives its own copy.
- `icons/` holds the static icons (ADR-0012 §6): the social brand marks are plain `.svg` files under `icons/brand/`,
  imported as components through the `?react` suffix and assembled into `SOCIAL_NETWORK_ICONS` by `icons/brand.ts`;
  `icons/types.ts` keeps the shared icon typing. An icon is decorative by default — the `.svg` file carries
  `aria-hidden="true"`; a labelled icon overrides it and passes its own `aria-label`. Named imports only, never runtime
  name lookups.
- `lib/` is flat and role-prefixed: `use-*.ts` is a hook, `*Provider.tsx` a provider, `kebab-case-context.tsx` a
  context, `*.ts` a pure helper — `lib/motion.ts` holds the motion presets consumers pass to the eager `EagerMotion*`
  elements of `lib/motion-elements.ts`, and `lib/use-now.ts` is the ticking-clock hook behind the notifications family's
  relative timestamps. Browser product state and routes belong in the workspace (`apps/kobato`) or sayaka's own fork
  (`apps/sayaka/src/ui`), editor glue in `@kobato/inkling`.
- Consumers import directly from `@kobato/ui/<path>`; there is no barrel. The package imports itself through its own
  specifier (`@kobato/ui/<path>`, helpers as `@kobato/ui/tests/utils/<name>`), never a relative path.
- Preserve SSR/hydration parity and the motion seams: `components/lazy-motion.tsx` (`LazyMotionConfig`) and
  `lib/motion-elements.ts` are the package's only `motion/react` importers.

## Backend access

- All RPC calls go through `orpc.<group>.<domain>.<endpoint>(flatInput)` from `@kobato/api/browser/client` (groups
  mirror `apiContract`); errors arrive as `ORPCError` rejections with `{ descriptor, issues }` in `data` — a ui module
  never inspects `data` for copy and installs no rejection interceptor. Wire error decoding lives in
  `@kobato/api/client/error`.
- Query keys and options come from `orpcQuery` in `@kobato/api/browser/orpc-query`; the contract's data hooks —
  `use-notifications`, the notifications reads with the read-state cache patch — come from
  `@kobato/api/browser/use-notifications`. The TanStack Query binding stays at that seam: production source here imports
  neither `@orpc/react-query` nor `@orpc/client`.
- The singleton's assembly (CSRF token store, same-origin `/rpc` URL) is documented in `packages/api/AGENTS.md`.

## Rules

- Production sources are browser-safe (no `node:*` value imports).
- Interface copy is a UI message id resolved through `useI18n()`; icons are named `lucide-react` imports or `?react`
  imports of the package's own `icons/brand/*.svg` files; conditional classNames go through `cn()`; JS-driven animation
  only through the `EagerMotion*` elements of `@kobato/ui/lib/motion-elements` under
  `@kobato/ui/components/lazy-motion`'s `LazyMotionConfig`, with constants from `@kobato/ui/lib/motion`.
- Never import `shiki` here — highlighted code arrives pre-rendered (SSR-only).
- Heavy widgets reach the bundle via React.lazy + Suspense, not top-level imports.
- Tests mirror the source tree under `tests/unit/` and `tests/snaps/` (the `ui-unit` / `ui-snaps` projects,
  `@kobato/test/projects/ui-projects.ts`); `tests/utils/render.tsx` is the workspace-canonical web render helper —
  ThemeProvider → settings contexts → `DocumentFactsProvider` → `I18nProvider` over the test facts — imported
  cross-package as `@kobato/ui/tests/utils/render` (`tools/test/AGENTS.md`).
