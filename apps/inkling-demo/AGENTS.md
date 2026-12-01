# Inkling demo

`apps/inkling-demo` is the standalone playground for `@kobato/inkling` (`pnpm demo`, port 4323), not part of the product
build. It composes the editor through inkling's source modules (plus `@kobato/inkling/register-card-decorate-adapter`
for its side effect), `@kobato/document/headless*`, `@kobato/sdk/cards/*`, and its own copies of the design system's
token and typeset sheets. Nothing the demo renders calls a procedure.

- React Router 8 **SPA** project like the workspace, so the build output is `build/client` as for every app.
  `src/root.tsx` is the document and imports the demo's stylesheets eagerly in one place; its body is wrapped in
  inkling's own `InklingHostProvider` (locale `en-US`, a translator over the `en-US` UI catalog, resolved theme `light`)
  — the music-player card's `useInklingI18n()` requires it. `src/routes.ts` holds the playground routes under
  `src/routes/`, each its own lazy chunk; path URLs (`/basic`), not hash URLs — that change is intended.
- `vite.config.ts` is one call to `frontEndConfig` (`@kobato/pack/vite/front-end-config`): port 4323, the demo's own
  `__APP_*__` identity, `svgr`, `allowedHosts` on the dev server and preview. It is the only config: `generate:content`
  runs `src/generate-content.ts` through vite-node under the same file, React Router plugin included.
- `src/styles/public.css` is the demo's single Tailwind compile: it takes the token sheet copied beside it, declares
  Inkling's theme tokens in its `@theme`, and composes the two card partials (`@kobato/sdk/styles/cards.css` and
  `@kobato/inkling/styles/cards.css`) like the workspace does.
- The playground components live in `src/inkling/` and are authored on Inkling's own theme classes;
  `src/inkling/components.json` is `@shadcn/lint`'s view of that zone. Internal imports use `@/...` (the demo exposes no
  `exports`). `src/generate-content.ts` regenerates `src/content/content.json` (`pnpm run demo:content`).
- Scripts (`pnpm -C apps/inkling-demo <script>`): `dev`, `build` (`react-router build` — run with the app directory as
  cwd like the other two apps, because the SPA prerender starts its preview server from cwd), `typegen`,
  `generate:content`.
- Tests under `tests/` are real behavior tests only, in the root `demo-unit` project, consuming Inkling through its
  public entries and the sanctioned `tests/utils/` fixture seam; `tests/typecheck/` holds compile-time contracts only.
