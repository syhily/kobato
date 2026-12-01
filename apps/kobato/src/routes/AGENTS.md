# Routes conventions

`apps/kobato/src/routes/` holds route modules — client loader / client action / meta / component orchestration. Every
loader and action runs in the BROWSER (SPA mode): data reaches the backend through the `orpc` singleton
(`@kobato/sdk/browser/client`) only — never `@kobato/server` (`tests/arch/route-server-surface.test.ts`), no DB imports,
no inline business logic. Render with `@/ui` (features) and `@/ui/design`. `routes.ts` is the URL contract; URLs and
physical paths stay stable. Non-page requests are Hono routes in the backend; components take plain props, never
`server/*` in JSX.

**The root loader is the client bootstrap**: `clientLoader` = `loadRootBootstrap()` (`public.content.bootstrap` through
the one-per-document memo), syncs the CSRF token (`setCsrfToken`) before any child loader fires, redirects to
`/admin/setup` (303) while `installState === 'noAdmin'` — except when the navigation is already for `/admin/setup`,
where the setup route's own `clientLoader` owns the installed case — and returns today's shape minus the server-only
fields. There is no `shouldRevalidate` override: React Router's default policy re-runs the root on every plain
navigation, and the fresh bootstrap it loads is the same memoized call the children join, so a stale tab's changes
surface without waiting for a form action.

## Trees and naming

Three nested trees, each with its own `routes/<tree>/layout.tsx`: `auth/` (the split-screen login and install), `admin/`
(the admin SPA), and `editor/` (the standalone editing shell). The public document trees are `apps/sayaka`'s; kobato
answers 404 for every public document URL. Neither `_index.tsx` nor `($slug).tsx` is used: `routes.ts` is the manifest
and files are named by **role** — `<area>/layout.tsx`, `<entity>/detail.tsx`, `<entity>/list.tsx`, `<entity>/index.tsx`
(the bare-prefix admin page), `<entity>/new.tsx` and `edit.tsx`, `<area>/<role>.tsx`. Adding a route: pick the area
directory, choose a role filename, add the manifest entry — never a new pattern.

## Patterns

- `clientLoader` for data and `clientAction` for form submissions, typed `Route.ClientLoaderArgs` /
  `Route.ClientActionArgs`; `redirect`, `data`, and thrown responses for control flow. SPA mode forbids `loader`,
  `action`, `middleware`, and `headers` exports on non-root routes.
- Guards: gate-only loaders collapse to `export const clientLoader = guardLoader('<role>')` (`@/lib/guard-loader` — it
  joins the bootstrap memo, then `requireRoleFromBootstrap`: anonymous → signin redirect with `redirect_to`, below-role
  → 403). Layouts needing more data inline the same two calls.
- Data loaders: `const boot = await awaitRootBootstrap()` then `orpc.<group>.<domain>(...)`; `boot.currentUser` is the
  viewer, `boot.blogSettings` replaces the settings-bundle getters, `boot.i18n` is the locale/messages catalog, and
  `boot.installState` drives the signin/setup 303 gates. Map `ORPCError` codes with `isOrpcErrorWithCode` (`NOT_FOUND` →
  `notFound()` from `@/lib/route-status`, `SERVICE_UNAVAILABLE` → a thrown 503).
- Actions: the server perimeter enforces CSRF — a failure arrives as a FORBIDDEN `ORPCError` carrying the
  `error.api.csrfFailed` descriptor; `isCsrfFailure` + `toClientActionResult` surface it as an error result, never a
  thrown crash. Auth and setup dispatch results go through `toClientActionResult(result, { locale, messages }, extra)`
  with the bootstrap's i18n; flow cookies ride the RPC response itself, so `redirect(result.to)` carries no headers.
- `auth/signin` and `auth/setup` are oRPC end to end: each loader and action applies its install gate on
  `boot.installState` (signin → `/admin/setup` while `noAdmin`, setup → `/admin/signin` once installed), then calls the
  `account.auth` / `account.setup` status procedures; the setup action re-reads the flag from `account.setup.status`
  instead of the session. The whole `account.setup` surface is `installGateExempt` — it IS the pre-install flow — while
  keeping the CSRF guard and the controller-side install-state re-checks. Dispatch goes through the `orpc` singleton,
  never the auth domain services directly; every `redirectTo` is re-sanitized inside the controller. Setup keeps the
  visible-error priority: the session gate answers before CSRF.

## Manifest anchors

- **Splat, index, and the bare `/` document** — the manifest holds NO page route for `/`; its LAST two entries mount
  `routes/not-found.tsx` outside the three layout groups — the root index route (the bare `/`) and the `*` splat
  (explicit id `routes/not-found-splat`, one 404 file). Both loaders throw `notFound()`, so the bare `/` and every miss
  render the root `ErrorBoundary` at 404.
- Resource routes are Hono routes in the backend and internal API endpoints are oRPC procedures, so the manifest holds
  page routes only; feed URLs are sayaka's.
- The admin and editor layouts set `handle.postFonts = true` so the root emits the post/code font links. The settings
  sub-layout hydrates the full `BlogSettingsBundle` once over oRPC and exposes `{ bundle, timeZones, masks }` via
  `useOutletContext()`.
