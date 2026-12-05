# UI conventions

`apps/kobato/src/ui/` is the admin product layer of the workspace: admin components plus domain controllers. Reusable
product orchestration (list/filter controllers, editor shells, draft persistence, uploads) lives HERE beside its
consumers; route modules wire loader data and hold no reusable orchestration. Leaf presentation components are
explicit-props — no reads from sessions, route params, request objects, or env vars.

## Component tiers

- **`design/`** — the workspace's design system, reached as `@/ui/design/<path>`: the primitives, the document shell,
  the notifications family, the cross-domain admin reuse modules (`AdminListPage`, `AdminPagination`, the
  `FilterPillBar` family with its `filter-fields.ts` descriptor vocabulary, `UploadImageDialog` / `CoverInputRow`, the
  labelled controls), `ConfirmDialog`, `SearchShortcutHint`, and the `lib/` hooks behind them (`use-filter-pills`,
  `use-admin-infinite-list`, `use-file-upload` — never hand-roll a fetch upload — `use-errored-src`, `use-sortable-*`,
  `use-mask`). `lib/` also owns the settings contexts and the wire features `use-logout` and `toast-api-error`;
  `components/CommentMarkdownEditor` is the design system's. No module in this tree reads the root loader for document
  facts — the root maps it into the document shell, and the only `useRouteLoaderData` calls under `apps/kobato/src` are
  the root's own `Layout`. See `src/ui/design/AGENTS.md`.
- `ui/shared/` — holds only `use-inkling-labels.ts` (the one reader of the document's `labels` fact; the page composer
  reaches it through here). It cannot join `design/`: it is editor glue that imports `@kobato/inkling`. Every other
  cross-domain reuse module is imported from `design/`, never from a feature directory.
- `editor/` — the page-body composer glue: `PageBodyEditor` (the only module other admin domains import, mounting
  Inkling's `InklingHostComposer` inside the design system's `InklingHostBridge` with the root-loader label table),
  `pickers/`, and the platform consumers; the music-card picker dialog is registered at module scope. Decorate chrome
  and `exportDOM` markup share the spec's constants (parity pinned by `apps/kobato/tests/unit/ui/editor/cards/`); spec
  `menu[].label`/`desc` are English fallbacks, the slash menu localizes through `labelKey`.
- `editor-shell/` — draft/publish orchestration: `useEditorShellState` orchestrates both shells (extend it, never add
  shared state); `editor-shell-save-core.ts` is the React-free save core — `createEditorSaveCore` owns the
  intent-to-outcome transitions (status, banner legs, conflict freeze, revision token, pending snapshot, optimistic
  publishedAt), and `use-editor-persistence.ts` is its React/request adapter holding the four mutations, the autosave
  hookup, and the local-draft session; the core is created once per mount and captures `detail`, `metaDraftFromEntity`,
  and the notification ports at mount — they must stay stable or pure per mount (the shell supplies stable callbacks and
  a pure mapper); the planners and the status and banner seams are pure modules beside it, the local-draft conflict
  latch is the `use-conflict-latch.ts` hook beside it, while `editor-shell-derived` serves both the persistence module
  and the shell; `useAutosave` is still the sole baseline owner behind `setBaseline`; `Post/PageEditorShell.tsx` are
  config-only; `Post/PageEditorRoute.tsx` delegate to `EditorRouteLoader`.
- `editor-meta/` — the post/page meta form family; `account/`, `music/` (+ `music/player/`), `branding/` — product
  domains; `settings/` has its own AGENTS.md. Token rules (merge groups, dark tiers) live in
  `apps/kobato/src/ui/design/styles/AGENTS.md`.

## File naming

`PascalCase.tsx` — a React component (one per file); `use-kebab-case.ts(x)` — a hook (camelCase hook filenames are
banned); `kebab-case.ts` — a module of components; `*-context.tsx` — a context provider; `filter-fields.ts` — the
filter-descriptor family; `index.ts` — banned. Directories are plural for entity collections and match the `@kobato/api`
contract group they drive; mass-noun domains stay singular (`jobs/` matches the `admin.jobs` wire group while the screen
keeps operator-facing nouns — route `/admin/tasks`, copy `admin.tasks.*`).

## Component & styling rules

- Compose with children and slots, not boolean prop matrices; React 19: no `forwardRef` on new components.
- `@/ui/design` primitives are called by their role-named props — never a restyling `className`; a layout class goes on
  a plain wrapper. Raw HTML uses `dangerouslySetInnerHTML` on the host element — no generic wrapper. Conditional
  classNames go through `cn()`.
- Icons: named imports from `lucide-react`, plus the brand marks — plain `.svg` files imported through the `?react`
  suffix (`@/ui/design/icons/brand/*.svg`, and `ui/analytics/metric-brands/<brand>.svg` for the analytics brands).
  Interface copy is a UI message id resolved through `useI18n()` (tests rendering `@/ui/design/components` primitives
  directly mount `I18nProvider`, `@tests/utils/i18n-render.tsx`).
- Animation is Motion Only: the `EagerMotion*` elements from `@/ui/design/lib/motion-elements` under the root
  `MotionConfig`, with constants from `@/ui/design/lib/motion` (root `AGENTS.md` holds the full rule). **Shiki is
  SSR-only** — never import `shiki`/`@shikijs/*` here (Oniguruma `.wasm` violates the strict CSP). Use `<Image />` from
  `@/ui/design/components/Image` for transformed remote images. Stateful orchestrators aim for ≤500 LOC per file.

## Content editors

- Storage: Lexical states (`@kobato/api/floor/lexical/schema`); the friends grid is the `page.show_friends` toggle, not
  a body block.
- `PageBodyEditor` mounts Inkling's `InklingHostComposer` over `useEditorSurface`, `blockQuoteAsideCycle`, and
  `excludeBaseNodes`, handing it the root-loader table through `labels={useKobatoInklingLabels()}` (the locale's Inkling
  label table arrives as root-loader data that the root maps into the document shell's `labels` fact); kobato glue (host
  cards, `KobatoImageNode`, upload/picker wiring) lives in `ui/editor/`, and host hooks sit under `.kobato-page-editor`
  in `apps/kobato/src/ui/styles/inkling-editor.css`. Editor copy lives in `admin.editor.*`; the entity noun never
  crosses a shared boundary as text — configs carry `entityLabelId` resolved via ICU `select`.
- `page` carries operator-facing booleans (`comments_enabled`, `show_toc`, `show_friends`) edited from `MetaSidebar` and
  consumed as render-time branches — never body mutations. The shared content metadata fields are declared once in
  `@kobato/api/contracts/admin/content-admin-base`; this app derives `ContentMetaDraftFields`,
  `EMPTY_CONTENT_META_DRAFT`, and `metaDraftFrom*` through `ui/editor-meta/content-meta-draft.ts` — required shapes, so
  a missing shared field fails compilation (key-set pinned against the schema shape too) — while
  `contentMetaPayloadFields` (`build-content-meta-payload.ts`, draft → wire base) is an explicit literal test-pinned
  over the schema shape, since it intentionally sends neither `published` nor `publishedAt`. Entity extras stay explicit
  beside their owners (post `visible`/`category`/`tags`/`alias`/`pinnedAt`, page `showFriends`); a shared toggle
  otherwise touches only the wire base edit, the db schema + migration (pinned by the db column test), the
  `MetaSidebar`/`PostMetaSidebar` toggle rows, and the fixtures.
