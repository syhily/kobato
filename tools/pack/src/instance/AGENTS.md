# The instance layer — everything that runs out of process

`src/instance/` holds two trees: the out-of-process instance driver (the lifecycle modules at the root of the layer,
their `client/`, and `process.ts`) and the Playwright journey support (`browser/` + the package's
`playwright.config.ts`). Both drive a kobato or sayaka instance as a REAL separate process — over HTTP or a real browser
— and never load a source graph. The package's one wildcard export maps every specifier
(`@kobato/pack/instance/<module>`, `@kobato/pack/instance/client/<name>`, `@kobato/pack/instance/process`,
`@kobato/pack/instance/browser/<name>`). It is the out-of-process half of the former `@kobato/test`; the in-process
Vitest infrastructure lives in `@kobato/test` (`tools/test/AGENTS.md`), which the package depends on and which never
imports this layer. Keep every module importable with zero side effects.

## Instance driver (the layer's root modules, `client/`, `process.ts`)

Everything that drives an instance as a real separate process, in two halves with no dependencies between them:

- **Lifecycle** (CLI entry scripts only) — `server-process.ts` (the one booted-server seam over `process.ts`: the
  `BootedServer` record, `bootServerProcess` / `stopServerProcess` / `waitForServerHttp`, and the one
  `SHUTDOWN_TIMEOUT_MS`; every suite boots, waits for, and stops its servers through it), `check.ts` (the one check
  harness: `CheckResult` + `createCheckRunner`, which `split-smoke-context.ts`'s `check()` wraps), `temp.ts` (per-run
  temp roots and smoke databases), `release-instance.ts` (unpacked releases as HTTP instances: `prepareRelease` extracts
  a tarball through the server's own reader or takes a release directory, `bootServer` runs `server/cli.js --config`,
  `bootSayakaServer` runs `server/index.js`, `runLauncher`/`runDoctor` go through the shipped launcher and the CLI),
  `dev-instance.ts` (the repository DEV servers: kobato — one server, the API and the workspace — and sayaka, each
  through the app's own `dev` script with the Vite passthrough flags `--host`, `--port`, `--strictPort`, `--logLevel`),
  `seed.ts` (plain-SQL state for STOPPED instances), `suite-instance.ts` (the PAIR boot: fresh kobato proves the
  `/health` 303 gate → fresh sayaka proves the `/` 303 gate through sayaka → stop kobato → seed → restart kobato behind
  the RUNNING sayaka; `stopSuiteInstance` SIGTERMs both and removes the temp root), `analytics.ts` (the DuckDB sidecar
  AFTER shutdown), `split-smoke.ts` (the `split:smoke` entry: it owns the prelude — the temp root becomes reachable to
  the signal/exit handlers the moment it exists, then the smoke files are staged and the ports picked — the ordered
  `PHASES` table with each phase name logged as a section header, the config write and the pair boot inside the `try`,
  the `finally` shutdown, and the summary; a setup error inside a phase aborts the run as the `boot` failure), the
  `split-smoke-<phase>.ts` modules — one per concern, each exporting a `(ctx: SmokeContext) => Promise<void>` run
  function; a new check goes into the phase owning its concern, appended in order, and keeps its name (the 54-check
  count is stated in the Live-instance suites section below) — and `sdk-smoke.ts` (the `sdk:smoke` entry: boots kobato
  alone behind `reference-front.ts` — a Hono app composing the four `createKobatoHono` middlewares, the one driver
  module that imports the sdk — and runs ten checks: the front's own document, the forwarded bootstrap answering
  kobato's envelope alike beyond the volatile `csrfToken`, the forwarded workspace shell with its nonce CSP, the
  forwarded `/editor/*` shell, a forwarded asset miss answering kobato's 404, the webmention cap, the RUM relay's cap
  and compressed-batch veto, an in-range batch relayed `no-store`, and an unreachable upstream answering 502). The
  checks share four sibling modules a phase imports selectively: `split-smoke-context.ts` (the `SmokeContext` handed to
  every phase and the `check()` helper with its results list), `split-smoke-boot.ts` (boot and stop),
  `split-smoke-probes.ts` (HTTP, cookie jars, ETags, the CSP-nonce / asset-URL / bootstrap-`csrfToken` extraction rules,
  and the headless-Chrome DOM probes), and `split-smoke-fixtures.ts` (the staged bytes, the plain-SQL settings rows, and
  the seeded post). The headless Chrome behind the DOM dumps is resolved per platform by `headlessChrome()` —
  `KOBATO_SMOKE_CHROME` names an explicit executable — and a machine with none skips those checks, saying so.
- **`client/`** (what the live-instance suites speak) — `http.ts` (`E2eClient`, the `KOBATO_E2E_*` env contract:
  `KOBATO_E2E_BASE_URL` is kobato's origin for backend-direct checks, `KOBATO_E2E_PUBLIC_URL` is sayaka's origin for
  everything a browser reaches; the oRPC signin helpers over the auth flow), `rpc.ts` (`callE2eRpc`; `path` is the
  camelCase structural router path — kebab-case `.route()` strings are OpenAPI metadata, not the RPC wire path),
  `browser-env.ts` (the `KOBATO_BROWSER_*` env contract; `KOBATO_BROWSER_BASE_URL` is the sayaka origin).

Rules the driver keeps:

- The layer reaches `@kobato/api/floor/settings` (the rate-limit defaults `seed.ts` and `split-smoke-fixtures.ts`
  stage), `@kobato/api/floor/utils`, `@kobato/test`, and its own modules. `apps/kobato/tests/arch/package-dag.test.ts`
  pins both trees: the driver imports only `@kobato/api/floor/settings`, `@kobato/api/floor/utils`,
  `@kobato/test/repo-root`, and its own modules — the exceptions are `reference-front.ts`, which imports `@kobato/sdk`'s
  `createKobatoHono`, `hono`, and `@hono/node-server`, and `release-instance.ts`, which reads a release through
  `@kobato/server`'s `infra/distribution/layout` and `tarball` (the same reader the self-update uses); the browser
  support imports `@playwright/test`, `@kobato/api/floor/utils`, the driver's `client/`, and its own modules; the driver
  never reaches the browser support, the release pipeline (`src/dist/`), or the Vite plugins.
- The config file always lives inside the per-run temp root; config vars never come from the parent env (env > file
  would silently override the converged file); seeding only touches a STOPPED database; every boot pairs with a stop
  (`stopDevServer`, `stopSuiteInstance`) that SIGTERMs the child and removes the temp root — entry scripts call it from
  `finally`. A sayaka boot survives kobato restarts (per-request upstream clients), so suite boots restart kobato behind
  a running sayaka. Never boot anything against the repository's own `kobato.config.json` / `./data`.
- Entry scripts run under plain `node` type-stripping, so every module they reach — `process.ts`, the lifecycle half,
  and `client/browser-env.ts` — stays free of non-strip TS syntax (no parameter properties, enums, or namespaces);
  `client/http.ts` and `client/rpc.ts` load under Vitest, Playwright, or `vite-node` only. `process.ts` is the shared
  primitive set (`fail`, `sleep`, `pickFreePort`, `fetchManual`, `scrubbedParentEnv`, `watchChildExit` /
  `raceChildExit`).

## Browser journeys (`browser/` + the package's `playwright.config.ts`)

- `browser/` runs under Playwright only: `journey.ts` (signin through the oRPC auth flow, page journeys,
  console/hydration probes), `settings-api.ts` (admin HTTP staging over `client/`), `fixtures.ts` (the `test`/`expect`
  factory both apps' specs import), and `global-setup.ts` (the one Playwright global setup both projects share — stages
  one post and resets the general-settings baseline through the sayaka-forwarded admin).
- `playwright.config.ts` runs two projects over ONE booted pair — kobato's workspace journeys in
  `apps/kobato/tests/browser/` and sayaka's public journeys in `apps/sayaka/tests/browser/` — with one shared
  `globalSetup` and `baseURL` = the sayaka origin, so the shared sign-in and staging helpers reach the admin through
  sayaka's forwarded families. Every path is anchored on `REPO_ROOT`, so the HTML report and the per-project results
  land under `apps/<app>/tmp/`. Browser channel: the bundled Chromium unless `KOBATO_BROWSER_CHANNEL` names another
  (`KOBATO_BROWSER_CHANNEL=chrome` drives the installed Google Chrome); `KOBATO_BROWSER_HEADLESS=0` shows the window.
- `src/dist/browser.ts` spawns `pnpm --filter @kobato/pack exec playwright test --config <this config>`; `test:browser`
  runs the journeys against `KOBATO_BROWSER_BASE_URL` when it is set and otherwise boots the pair like `dist:browser`.

## Live-instance suites

`pnpm run split:smoke` (the split perimeter smoke, 54 checks), `pnpm run sdk:smoke` (the reference-front smoke, ten
checks), and `@kobato/pack`'s release suites over the booted pair — `dist:smoke`, `dist:e2e`, `dist:browser`,
`test:browser` (`tools/pack/AGENTS.md`; coverage in `apps/kobato/tests/AGENTS.md` and `apps/sayaka/AGENTS.md`). The
release suites take `[kobato-release] [sayaka-release]` — each a tarball or a release directory — and default to
`dist/kobato-<target>.tar.gz` and `dist/sayaka-<target>.tar.gz`.
