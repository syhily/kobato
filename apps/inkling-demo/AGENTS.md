# Inkling demo

`apps/inkling-demo` is the standalone playground for `@kobato/inkling` (`pnpm demo`, port 4323). It imports the editor
through its public entries (`@kobato/inkling`, `@kobato/inkling/headless*`, `@kobato/inkling/cards/*`) and
`@kobato/ui`'s stylesheets (never its JS); it is not part of the product build.

- React Router 8 **SPA** project like the workspace (`react-router.config.ts` — `appDirectory: 'src'`, `ssr: false`,
  `routeDiscovery: { mode: 'initial' }`), so the build output is `build/client` as for every app. `src/root.tsx` is the
  document (charset, the iOS viewport meta, title, `Links`; body: `Navigator` + `Outlet` + `Scripts`, wrapped in
  inkling's own `InklingHostProvider` — locale `en-US`, a `react-intl` translator over the `en-US` UI catalog, resolved
  theme `light` — which the music-player card's `useInklingI18n()` requires; the music-player route re-provides the
  context with its own dark toggle) and imports the demo's stylesheets eagerly in one place; `src/routes.ts` holds the
  eight playground routes under `src/routes/` — `_index`, `basic`, `minimal`, `multiplayer` (`DemoApp` and its
  `editorType` / `isMultiplayer` props), `designsandbox`, `contentrestricted`, `html-output`, `music-player`. Every
  route module is its own lazy chunk, the music-player's included. The routes moved from hash URLs (`/#/basic`) to path
  URLs (`/basic`) — that change is intended.
- `vite.config.ts` is one call to `frontEndConfig` (`@kobato/pack/vite/front-end-config`): port 4323, the demo's own
  `__APP_*__` identity, `svgr` trailing, `allowedHosts` on both the dev server and the preview. `vite.node.config.ts` is
  the `generate:content` runner's config — the front-end config's React Router plugin cannot host vite-node.
- `src/styles/public.css` is the demo's single Tailwind compile; it takes the UI token sheet and composes Inkling's
  `cards.css` like the app surfaces do. Nothing the demo renders (Inkling + `@kobato/ui`) calls a procedure.
- Internal imports use `@/...` (the app's `tsconfig.json` alias for `src/`; the playground exposes no `exports`).
  `src/generate-content.ts` regenerates `src/content/content.json` — run `pnpm run demo:content` (the write path is
  anchored on the demo directory, never cwd).
- Scripts (`pnpm -C apps/inkling-demo <script>`): `dev` (`react-router dev`, from the repository root), `build`
  (`react-router build` — run with the app directory as cwd like the other two apps, because the SPA prerender starts
  its preview server from cwd), `typegen`, `generate:content`. Root `pnpm run lint` and the pre-commit hook run the
  demo's `typegen` beside the two other apps.
- Tests under `tests/` are real behavior tests only, in the root `demo-unit` project; they consume Inkling through its
  public entries and the sanctioned `tests/utils/` fixture seam (`pnpm test apps/inkling-demo`). `tests/typecheck/`
  holds compile-time contracts only — no runtime assertions.
