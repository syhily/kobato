# Observability

The OpenObserve telemetry domain: the settings-driven runtime, the provisioning and verification pipeline, the stream
retention, and the bundled assets (the RUM privacy VRL plus the four dashboards). The instrumentation layer is
`@kobato/server/infra/trace/`; the wire vocabulary — the RUM bootstrap shape, the metric names, the log stream name — is
the floor's, under `floor/settings/telemetry/`. OpenObserve itself is external: never embedded, never started by the
server, never in the release bundle.

## Configuration

- ONE source: the `observability` settings section. No `kobato.config.json` key and no environment variable activates
  telemetry; secrets (`password`, `rumClientToken`) are encrypted under `security.encryptionKey`. The site name doubles
  as the OpenObserve organization AND the RUM application id.
- `config.ts` validates: `sampleRate` ∈ [0,1], frontend `sessionSampleRate` ∈ [0,100]; endpoint URLs reject credentials,
  query strings, and fragments; `organization` matches a closed path-segment grammar; `isSecureObservabilityOrigin`
  accepts HTTPS anywhere and plain HTTP only for loopback and private/reserved IP literals. An enabled but incomplete
  configuration emits one safe startup error with field names only and disables the affected pipeline — boot is never
  blocked.
- Two keyed HMAC fingerprints (`obs2`, keyed with the encryption key because the admin UI sees them): CONNECTION
  (endpoint, organization, username, password — stored as `verifiedFingerprint`; the runtime activates only while it
  matches) and RUNTIME (every pipeline-affecting value — drives restart detection only). `runtime-manager.ts`
  hot-applies the row: a fingerprint change restarts providers, `enabled: false` stops them, an invalid or unverified
  row never constructs one. No build-time telemetry gate — development and production run the same semantics.

## Provisioning, verification, retention

- `admin.observability.testConnection` (`provision.ts`) ensures the organization, probes the version, installs the RUM
  privacy pipeline and function, creates or reuses the RUM client token, imports or updates the four dashboards by
  title, writes the token back into the settings row, and starts the runtime. Every step is idempotent — the failure
  mode is a retry, not a duplicate; an asset-sync failure is reported beside `ok: true` and retried through
  `admin.observability.provision`. The management client (`o2-client.ts`) retries idempotent GETs exactly once after a
  250 ms backoff on network/timeout failures; mutations never retry.
- Bundled assets carry a `provisionedFingerprint`: at boot the server re-provisions when the build's fingerprint
  changed, without an admin click and without overwriting the operator's other OpenObserve objects. The pipeline
  identity is content-addressed — the SHA-256 of the canonical `rum-privacy.vrl` rides the pipeline description
  (`vrl-sha256=…`).
- `pipeline-verify.ts` probes the stored pipeline (name/version/hash, `enabled`, source stream `_rumdata`, exactly
  input→function→output, `after_flatten`, and the SHA-256 of the actual stored function body) with a 1.5 s timeout and
  never throws; only success opens `frontend-gate.ts` — the process-wide gate the root loader, the CSP, and the relay
  read. One 15 s interval rechecks and flips the gate both ways; the browser polls `public.observability.rumStatus`
  every 10 s, so worst-case detection is ~25 s. A stopping runtime's cleanup is runtime-scoped (token guard), so an
  HMR-disposed runtime cannot clear its replacement's gate.
- Stream retention (`retention.ts`) is opt-in: `retentionDays = 0` (the default) leaves the operator's policy untouched;
  a positive value is enforced on every settings save, at boot, and once 60 s delayed after the runtime reaches
  `running` (streams are created lazily by first ingest) — drift-only writes, OSS granularity is one day.

## Instrumentation (`infra/trace/`)

- The facade is the no-op seam; only `runtime.ts` and `logs-runtime.ts` import the OTel SDK
  (`apps/kobato/tests/arch/trace-sdk-boundary.test.ts`); `orpc-instrumentation.ts` reaches it solely through
  `@orpc/opentelemetry`, which the runtime enables beside the provider (oRPC's built-in `~tracing` plugin then emits
  `orpc.<group>/<domain>/<procedure>` with `find_procedure`, `decode_input`, `validate_input.N`, `middleware.N`, and
  `handler` children, the inbound W3C context as parent). The span vocabulary is closed: `http.server` (the middleware;
  `/health` and `/ready` excluded, W3C context only), the oRPC request span, `db.sqlite.query`, `db.duckdb.query` (the
  closed operation set of `runAnalyticsQuery`), `cache.lookup`, `http.client` (`safeFetch`), `image.worker`, and
  `job.run` (the scheduler task key). Route templates come from `route-registry.ts`; `sanitize.ts` is the closed
  attribute grammar — an undeclared key drops the attribute, and paths, queries, hosts, URLs, file paths, entity IDs,
  expanded SQL, and bound values are never attributes.
- The metric catalog is closed: names in `floor/settings/telemetry/metrics.ts`, kinds and attribute sets in
  `infra/trace/metrics.ts`; an undeclared metric name, an undeclared attribute key, or a declared key with an invalid
  value drops the measurement, and non-finite values never reach the SDK. DELTA temporality (counters and histograms
  export each interval's increment, up-down counters stay cumulative), `event_loop.delay` an observable gauge,
  trace/session IDs and URLs never labels, and resource attributes exactly `service.name`, `service.version`,
  `deployment.environment`.
- Logs are a closed projection of the application's own Pino lines, never a general pipeline: `infra/logger/sink.ts`
  installs beside stdout (empty slot only, cleared by identity, sink exceptions fenced); `log-record.ts` drops lines
  over 32 KiB, malformed, `debug`/`trace`, marker-bearing (`{E}`/`{/E}`/`[REDACTED]`), and every `scope=trace` record,
  mapping info/warn/error/fatal to OTel severity 9/13/17/21; `logs-runtime.ts` exports OTLP to `/v1/logs` with
  `stream-name: kobato_logs`, one in-flight export, and 8-attribute/256-character record limits. No `msg`, `req`/`res`,
  header, URL, request-id, pid, hostname, or error-message/stack column exists — dashboard SQL uses only the closed
  column set.
- `export-health.ts` records the latest failed export per signal (error class name + timestamp, never a message) as
  `runtime.lastExportError`, cleared on the next success — "running but dropping" is visible without log scraping.

## Dashboards (`assets/dashboards/`)

Four versioned dashboards imported or updated by title: **Overview**, **Server**, **Browser**, **Correlation**. SQL
conventions: RUM nanosecond durations divide by `1000.0` and alias `_us` (`view_inp_us` is already microseconds; no view
is a fake `0`), each DELTA `_sum`/`_count` row is one export interval's increment so panels total with `sum(value)`, and
`_search` cannot join logs to traces — Correlation is separate tables keyed by trace/span id. The asset contract test
fails a dashboard query using a RUM duration without the conversion, and the pipeline asset test fails if the VRL
changes without its hash pin.

## Commands

`pnpm test packages/server/tests/unit/server/domains/observability` and
`pnpm test packages/server/tests/unit/server/infra/trace` cover the domain; the DEV OpenObserve container and the
end-to-end smoke are `tools/pack/src/trace/AGENTS.md`'s.
