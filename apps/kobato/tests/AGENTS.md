# App test conventions

Test trees for the kobato app — the workspace SPA and the backend entry (`apps/kobato/AGENTS.md`) — and the
cross-package architecture guards, plus the two live-instance suites. Vitest trees import app source through `@/...`,
helpers through `@tests/...` (the web render helpers under `tests/utils/` are the workspace's own), and the canonical
product helpers cross-package from `@kobato/server/tests/utils/`; React Router's `./+types/*` stays relative.

- **`tests/{unit,snaps}/`** — tests mirroring `apps/kobato/src/` (`routes/`, `ui/`, `seo/`, `document/`, `lib/`,
  `server/`). Unit and snapshot suites reach the backend only through `@tests/utils/stub-kobato`, pinned by
  `tests/arch/workspace-stub-seam.test.ts`; the route `it` suites keep the in-process router helper
  (`@tests/utils/orpc-client-mock`) because they drive the real router against a real database. The design system's own
  tests mirror it under `tests/{unit,snaps}/ui/design/`; `tests/{unit,snaps}/ui/shared/` keeps only the
  app-fixture-driven cases that exercise the reuse families through a domain's `filter-fields.ts`. Each tree is one
  project, defined in `@kobato/test/projects/kobato-app-projects.ts`; `tests/arch/` is its own `app-arch` project;
  `app-unit` and `app-snaps` run on vmThreads. DOM-rendering tests declare their environment per file
  (`@vitest-environment happy-dom` / `jsdom` — the projects default to node). The dialog: Base UI's `Dialog.Popup`
  requires a `Dialog.Portal` ancestor and a portal never reaches server markup, so a server-rendered string can never
  show a real dialog's content — the `app-snaps` setup registers `@tests/utils/dialog-content-mock`, which keeps the
  real `Dialog` root, trigger, title, description, header, and footer and replaces only the portal-bound `DialogContent`
  with an open-gated inline shell; no suite registers it itself. A dialog's portal, focus, variants, and close control
  are pinned against the real module on the client (`tests/unit/ui/design/components/dialog.test.tsx`), and a
  client-rendered suite never doubles the dialog. The runtime-`TZ` write test (`unit/ui/analytics/time-labels.test.ts`)
  runs alone in the `app-tz-unit` forks project — never under `app-unit`. The `ui/editor-shell/` suites run on real
  collaborators — a `QueryClientProvider`, the real autosave and drafts hooks over `fake-indexeddb` (the static
  `use-editor-shell-state.test.tsx` render uses neither), the matchMedia stub from
  `@kobato/sdk/tests/utils/stub-match-media` — and inject deferred-promise fns from `@tests/utils/deferred-promise` with
  the draft-store resets of `@tests/utils/draft-db` instead of mocking TanStack Query or the hooks.
- **`tests/it/`** — the route-level integration trees that drive the workspace route modules' `clientLoader` /
  `clientAction` against a real database through `@kobato/server`'s test harnesses, plus the cross-package Hono-layer
  test (`hono-forward.test.ts` — the real `@kobato/sdk` forwarder in front of the real `@kobato/server` RPC app over two
  loopback node servers, the one place the two may meet). `app-it` and `app-duckdb` keep `isolate: true` because every
  file boots a server perimeter.
- **`tests/arch/`** — the architecture and contract guards spanning every package: the package DAG (declared imports,
  src targets, the `pack → test` direction, and the workspace graph acyclic across every dependency kind), the public
  packages' manifest pin, the module-level value-import cycle scan, the client tree's browser safety
  (`web-direction.test.ts`) and the intra-app feature graph, the client bundle, i18n boundaries, log-message literals,
  the Zod message-id install points (`zod-message-ids.test.ts`), the Tailwind compile and source-ownership contracts,
  and the Vitest project registry itself. A new pin gets its walk, file reads, and import extraction from the shared
  scan module `@tests/arch/repo-scan` — never a private copy — and every allowlist row that names a repository path is
  checked for liveness through `expectLivePaths`, so a stale row fails the suite. Runs in `app-arch` on the product-free
  Node setup.
- **DuckDB** — every file that spins up the real DuckDB engine lives in `tests/it/` named `*.duckdb.test.ts`; membership
  is by filename, never a manual list (`tests/arch/duckdb-project-files.test.ts`). Run with `pnpm test:duckdb`.
- **`tests/e2e/`** — true HTTP e2e over a real kobato+sayaka pair (booted by `dist:e2e`) via plain `fetch`; admin and
  workspace surfaces talk to kobato's origin directly, public-document checks go through sayaka's. No in-process
  shortcuts, no `vi.mock`. **Not part of `pnpm test`.** The `KOBATO_E2E_*` env contract is injected, plus
  `KOBATO_E2E_DATABASE` — the one sanctioned seam for state no HTTP surface can stage (use only when no admin RPC
  exists; always restore). Mail never leaves the machine. The HTTP/oRPC helpers come from
  `@kobato/pack/instance/client`.
- **`tests/browser/`** — real-browser Playwright journeys for behavior jsdom cannot prove; admin/editor/settings
  journeys only (the public-site journeys live in `apps/sayaka/tests/browser`). Spec files import the SHARED journey
  support from `@kobato/pack/instance/browser/*`. **Not part of `pnpm test`**: `pnpm run test:browser` boots a throwaway
  pair or targets `KOBATO_BROWSER_BASE_URL`; `pnpm run dist:browser` always boots the pair from the release tarballs.
  Browsers: the bundled Chromium unless `KOBATO_BROWSER_CHANNEL` names another. One worker, files serial; never point an
  external target at production.

Cross-cutting integration tests live inside the owning package's `tests/it/` under the primary domain — there is no
`features/` bucket. Cross-package contract pins live in `tests/arch/`, never beside the moved trees. Artifacts and the
HTML report land under the ignored `tmp/`.

```bash
pnpm run test:duckdb
pnpm test apps/kobato/tests/unit apps/kobato/tests/arch
pnpm run test:browser
pnpm run dist:browser
```
