# UI module conventions

`src/ui/design/` is the workspace's design system: design tokens, base styles, shadcn/Base UI primitives, static icons,
theme and i18n providers, the document shell, the shared document modules, generic presentation hooks, the wire features
the workspace renders that call a procedure (the notifications family, `use-logout`, `toast-api-error`), and the
workspace's cross-domain reuse modules (the `list/`, `filter-bar/`, `image-edit/`, and `form/` families,
`ConfirmDialog`, `SearchShortcutHint`, the `sortable` dnd adapter). Sayaka renders its own fork under
`apps/sayaka/src/ui` and imports nothing from here. The design system imports `@kobato/api`, `@kobato/sdk`,
`@kobato/inkling` (the one host-bridge context import), and React Router where a feature needs it; it never imports a
workspace feature, a route, the app lib, or a backend package (`apps/kobato/tests/arch/web-direction.test.ts`). A
procedure-calling hook that imports no UI module, no message copy, and no route data is not a design module but the
sdk's browser assembly's (`@kobato/sdk/browser`, `apps/kobato/tests/arch/base-react-free.test.ts`).

- `components/` holds reusable primitives, not product screens — a component file never defines a hook (a context/hook
  pair lives in `lib/`). A primitive takes no `className` from its callers (`shadcn/no-restyle`): appearance and spacing
  are role-named props composed through `cva`, and a caller's layout class goes on a wrapper element.
- `components/document-shell/` is the document shell the workspace root mounts: `DocumentShell` renders `<html>`
  (language, theme class, font variables and links, preconnects, `I18nProvider`, `ChunkReloadOverlay`, and the `head` /
  `bodyEnd` slots); `DocumentProviders` mounts the provider stack — `ThemeProvider` → `BlogSettingsProvider` →
  `MotionConfig` → `LocaleSyncProvider` — reading the facts from the shell's context. The app's root maps its loader
  data to `DocumentFacts` (`lib/document-facts-context.tsx`); the shell never sees `content.bootstrap`'s DTO, and no
  module here reads React Router's `useRouteLoaderData` — shared modules read the facts hooks instead
  (`useDocumentClock`, `useDocumentCsrfToken`, `useDocumentLabels`).
- `components/InklingHostBridge.tsx` bridges the design system to the editor: it reads this package's `useI18n()` /
  `useTheme()` and provides the editor's host context (`@kobato/sdk/context/InklingHostContext`) to a subtree. The
  music-player family the bridge feeds is the sdk's (`@kobato/sdk/cards/*`).
- `components/notifications/` is the notifications family the workspace renders; every procedure call goes through
  `orpcQuery.public.notifications.*` or the frozen `admin.notifications.*` set
  (`apps/sayaka/tests/arch/frozen-admin-set.test.ts`), and its data hooks are the sdk's
  (`@kobato/sdk/browser/use-notifications`).
- The comment surface: `components/CommentMarkdownEditor.tsx` is a controlled Markdown editor (`value`, `onChange`,
  `focusOnMount`, `id` so a host `<label htmlFor>` works, …) over `lib/comment-markdown-insert.ts` (the pure Markdown
  action model), with a write / preview tab pair — preview is on demand, refreshing only when the body changed, through
  `lib/use-comment-preview.ts` (`orpc.public.comments.preview`), rendered by `components/CommentContentHtml.tsx` via the
  contract's `'comment'` sanitize preset; a preview failure is toasted via `toastApiError` with a fallback to the write
  tab. A comment body is a Markdown string on the wire; this package holds no Lexical runtime. Sayaka's public comment
  editor is its own fork.
- `lib/` is flat and role-prefixed: `use-*.ts` hooks, `*Provider.tsx` providers, `kebab-case-context.tsx` contexts, pure
  helpers `*.ts`. Load-bearing members: `blog-settings-context.tsx` (one context per settings section, never one bundle
  context — adding a section is a context plus a `SECTION_CONTEXTS` row), `LocaleSyncProvider` with its transport
  (`lib/locale-sync.ts` — a `BroadcastChannel` notice, not state; peers flush their dirty cards and reload; a missing or
  blocked API degrades to a no-op), the chunk-recovery family (`lib/chunk-error.ts`, `lib/chunk-reload.ts`,
  `components/ChunkReloadOverlay.tsx`) the workspace's `use-chunk-error-recovery` drives, `lib/viewport-zoom-lock.ts`
  (the refcounted iOS lock `useIosNoZoomOnFocus` holds), `lib/toast-api-error.ts` (sonner toast copy by message id over
  API errors), and `lib/use-logout.ts` (the logout over `account.auth.logout`; its CSRF token comes from the document
  shell, never from React Router).
- `icons/` holds the static icons: the social brand marks are plain `.svg` files under `icons/brand/` imported through
  the `?react` suffix and assembled into `SOCIAL_NETWORK_ICONS`. An icon is decorative by default (the file carries
  `aria-hidden="true"`); a labelled one passes its own `aria-label`. Named imports only, never runtime name lookups.
- `styles/` owns the generic token, typeset, and dark-variant partials; the workspace's compile entry
  (`apps/kobato/src/styles/admin.css`) scans the whole `src/ui` tree — there is no separate design-system compile and no
  module imports a partial directly (`apps/kobato/src/styles/AGENTS.md`).
- Modules import each other as `@/ui/design/<path>`; there is no barrel and no relative specifier. The design system is
  the one `@/ui/` root every feature may import (`tests/arch/admin-feature-graph.test.ts`).

## Backend access

- All RPC calls go through `orpc.<group>.<domain>.<endpoint>(flatInput)` from `@kobato/sdk/browser/client`; errors
  arrive as `ORPCError` rejections with `{ descriptor, issues }` in `data` — a ui module never inspects `data` for copy
  and installs no rejection interceptor. Query keys and options come from `orpcQuery` in
  `@kobato/sdk/browser/orpc-query`; production source here imports neither `@orpc/tanstack-query` nor `@orpc/client`.
- Interface copy is a UI message id resolved through `useI18n()`; icons are named `lucide-react` imports or `?react`
  imports of the package's own brand icons; conditional classNames go through `cn()`. Production sources are
  browser-safe (no `node:*` value imports); never import `shiki` here — highlighted code arrives pre-rendered.
- Preserve SSR/hydration parity and the motion seam: `components/document-shell/DocumentProviders.tsx` (the root
  `MotionConfig`) and `lib/motion-elements.ts` are the package's only `motion/react` importers; JS-driven animation goes
  only through the `EagerMotion*` elements under the root `MotionConfig`, with constants from `lib/motion`.
- Tests mirror the source tree under `apps/kobato/tests/{unit,snaps}/ui/design/`; `apps/kobato/tests/utils/render.tsx`
  is the workspace web render helper (ThemeProvider → settings contexts → `DocumentFactsProvider` → `I18nProvider`).
  `components/dialog.tsx` is only ever proven on the client — Base UI's popup requires its portal and a portal is
  client-only — so its portal, focus, variants, and close control live in
  `apps/kobato/tests/unit/ui/design/components/dialog.test.tsx`, never in a server-rendered string.
