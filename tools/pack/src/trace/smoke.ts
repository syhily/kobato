import type { O2Context, SearchResponse, TraceState } from '@kobato/pack/trace/lib'
import type { BrowserContext, Page } from '@playwright/test'

import {
  observabilityStatusOutputSchema,
  type ObservabilityStatusOutput,
  type observabilityTestConnectionOutputSchema,
} from '@kobato/api/contracts/admin/observability'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { createCheckRunner, type CheckResult } from '@kobato/pack/instance/check'
import { SuiteClient, type StagedPost } from '@kobato/pack/instance/client/http'
import {
  bootKobatoDevServer,
  bootSayakaDevServer,
  stopDevServer,
  writeDevConfig,
} from '@kobato/pack/instance/dev-instance'
import {
  errorMessage,
  fetchManual,
  pickFreePort,
  runCommand,
  SUITE_FETCH_TIMEOUT_MS,
  sleep,
} from '@kobato/pack/instance/process'
import { seedInstalledInstance } from '@kobato/pack/instance/seed'
import { type BootedServer } from '@kobato/pack/instance/server-process'
import { assert, runSmokeSuite } from '@kobato/pack/instance/smoke-suite'
import { lexicalBodyWith, lexicalParagraph } from '@kobato/pack/trace/lexical-fixtures'
import {
  buildState,
  docker,
  ensureDocker,
  fail,
  generateFixture,
  generatePassword,
  getRumToken,
  listDashboards,
  listStreams,
  log,
  LOG_STREAM,
  o2Context,
  o2Json,
  o2NameListSchema,
  observabilityDashboardPath,
  RETENTION_DAYS,
  resolveFromRepo,
  search,
  upsertFunction,
  startOpenObserve,
  stopOpenObserve,
  waitForOpenObserve,
  warn,
} from '@kobato/pack/trace/lib'
import { applyRetention } from '@kobato/pack/trace/provision'
import { TRACE_METRIC_STREAMS } from '@kobato/server/floor/settings/telemetry/metrics'
import { RUM_PRIVACY_FUNCTION_NAME, RUM_PRIVACY_PIPELINE_NAME } from '@kobato/server/floor/settings/telemetry/pipeline'
import { REPO_ROOT } from '@kobato/test/repo-root'
import { chromium } from '@playwright/test'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import sharp from 'sharp'
import z from 'zod'

const observabilityStatusEnvelopeSchema = z.object({ json: observabilityStatusOutputSchema })

const DATA_TIMEOUT_MS = 60_000
const DEV_SHUTDOWN_TIMEOUT_MS = 20_000

const checks: CheckResult[] = []
const { check } = createCheckRunner({ results: checks, write: log })

async function stopDevServerOrFail(server: BootedServer): Promise<void> {
  if ((await stopDevServer(server, DEV_SHUTDOWN_TIMEOUT_MS)) === 'timeout') {
    fail(`DEV server did not stop within ${DEV_SHUTDOWN_TIMEOUT_MS / 1000}s`)
  }
}

interface SmokeFixtures {
  adminEmail: string
  adminPassword: string
  slug: string
  title: string
  search: string
  email: string
  token: string
  sqlValue: string
  rawUrl: string
  error: string
}

function fixtures(): SmokeFixtures {
  const id = randomBytes(5).toString('hex')
  return {
    adminEmail: generateFixture('smoke-admin') + '@example.invalid',
    adminPassword: generatePassword(),
    slug: generateFixture('smoke-secret-slug'),
    title: `Smoke post ${id}`,
    search: generateFixture('smoke-secret-search'),
    email: generateFixture('smoke-secret-email') + '@example.invalid',
    token: `tok_${randomBytes(16).toString('hex')}`,
    sqlValue: `' OR 1=1 -- ${generateFixture('smoke-secret-sql')}`,
    rawUrl: `https://signed.example.invalid/private/${randomBytes(8).toString('hex')}?sig=${randomBytes(8).toString('hex')}`,
    error: generateFixture('smoke-secret-error'),
  }
}

function fixtureNeedles(fx: SmokeFixtures): Array<{ field: string; value: string }> {
  return Object.entries(fx).map(([field, value]) => ({ field, value: String(value) }))
}

type ObservabilityTestConnectionResult = z.output<typeof observabilityTestConnectionOutputSchema>

async function saveObservabilitySettings(session: AdminSession, patch: Record<string, unknown>): Promise<void> {
  const result = await session.client.rpc<{ warnings: string[] }>(
    '/admin/settings/update',
    { section: 'observability', payload: { observability: patch } },
    { csrfToken: session.csrfToken },
  )
  assert(result.status === 200, `observability settings save failed (${result.status})`)
  const saved = await result.json()
  assert(saved.warnings.length === 0, `observability save returned warnings: ${saved.warnings.join('; ')}`)
}

async function readObservabilityStatus(session: AdminSession): Promise<ObservabilityStatusOutput> {
  const data = encodeURIComponent(JSON.stringify({ json: {} }))
  const res = await session.client.get(`/rpc/admin/observability/status?data=${data}`, {
    headers: { accept: 'application/json', 'x-csrf-token': session.csrfToken },
  })
  assert(res.status === 200, `observability status returned ${res.status}`)
  const body: unknown = await res.json()
  const parsed = observabilityStatusEnvelopeSchema.safeParse(body)
  assert(parsed.success, `observability status response has unexpected shape`)
  return parsed.data.json
}

async function waitForRuntimePhase(
  session: AdminSession,
  expected: ObservabilityStatusOutput['runtime']['phase'],
  timeoutMs = 90_000,
): Promise<ObservabilityStatusOutput> {
  const deadline = Date.now() + timeoutMs
  let last: ObservabilityStatusOutput | null = null
  while (Date.now() < deadline) {
    last = await readObservabilityStatus(session).catch(() => null)
    if (last?.runtime.phase === expected) {
      return last
    }
    await sleep(750)
  }
  throw new Error(
    `observability runtime did not reach ${expected} within ${timeoutMs / 1000}s (last=${last?.runtime.phase ?? 'unreadable'}, error=${last?.runtime.lastError ?? 'none'})`,
  )
}

async function configureObservability(
  session: AdminSession,
  state: TraceState,
  origin: string,
): Promise<ObservabilityTestConnectionResult> {
  await saveObservabilitySettings(session, {
    enabled: true,
    endpoint: state.endpoint,
    organization: state.organization,
    username: state.adminEmail,
    password: state.adminPassword,
    sampleRate: 1,
    includeRedactedSql: false,
  })

  const test = await session.client.rpc<ObservabilityTestConnectionResult>(
    '/admin/observability/testConnection',
    {},
    { csrfToken: session.csrfToken },
  )
  assert(test.status === 200, `observability connection test returned ${test.status}`)
  const tested = await test.json()
  assert(tested.ok === true, 'observability connection test did not report ok')
  assert(
    tested.provision.status === 'succeeded',
    `auto-provision failed: ${tested.provision.status === 'failed' ? tested.provision.descriptor.messageKey : 'unknown'}`,
  )
  assert(
    tested.provision.dashboards >= 4,
    `expected at least 4 provisioned dashboards, got ${tested.provision.dashboards}`,
  )

  const running = await waitForRuntimePhase(session, 'running')
  assert(running.verified, 'runtime is running but the connection is not verified')
  assert(running.provisioned && running.provisionedCurrent, 'provisioned assets are missing or stale')

  await saveObservabilitySettings(session, {
    logs: { enabled: true },
    frontend: { enabled: true, sessionSampleRate: 100 },
  })
  await waitForRuntimePhase(session, 'running')
  await waitForRumStatus(origin, true, 60_000)
  return tested
}

interface AdminSession {
  client: SuiteClient
  csrfToken: string
}

async function stagePost(origin: string, fx: SmokeFixtures): Promise<{ session: AdminSession; post: StagedPost }> {
  const client = new SuiteClient(origin, { timeoutMs: null })
  const login = await client.login({ email: fx.adminEmail, password: fx.adminPassword })
  assert(login.res.status === 302, `admin sign-in returned ${login.res.status}, expected 302`)
  const csrf = await client.adminCsrf()
  const body = lexicalBodyWith([lexicalParagraph(`Synthetic body. ${fx.email} ${fx.token} ${fx.rawUrl}`)])
  const post = await client.stagePost({
    csrfToken: csrf,
    label: 'post',
    meta: {
      title: fx.title,
      summary: `Synthetic summary ${fx.sqlValue}`,
      cover: '/images/open-graph.png',
      slug: fx.slug,
      published: true,
      contentLanguage: 'en',
      commentsEnabled: false,
    },
    body,
    publishedAt: new Date().toISOString(),
  })
  return { session: { client, csrfToken: csrf }, post }
}

async function stageScheduledPost(session: AdminSession, fx: SmokeFixtures): Promise<string> {
  const slug = `${fx.slug}-scheduled`
  const publishedAt = new Date(Date.now() + 8000).toISOString()
  const post = await session.client.stagePost({
    csrfToken: session.csrfToken,
    label: 'scheduled post',
    meta: {
      title: `Scheduled smoke ${fx.search}`,
      summary: 'Scheduled content used by the trace smoke job check.',
      slug,
      published: true,
      contentLanguage: 'en',
      commentsEnabled: false,
    },
    body: lexicalBodyWith([lexicalParagraph('Scheduled synthetic body for the job.run smoke check.')]),
    publishedAt,
  })
  return post.slug
}

async function makeLargeJpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 6000, height: 4000, channels: 3, background: { r: 70, g: 110, b: 150 } },
  })
    .jpeg({ quality: 90 })
    .toBuffer()
}

interface TraceRow {
  trace_id?: string
  span_id?: string
  reference_parent_span_id?: string
  operation_name?: string
  http_route?: string
  request_method?: string
  duration?: number
  status_code?: number
  http_response_status_code?: number
  span_status?: string
  start_time?: number
  _timestamp?: number
  service_name?: string
  [key: string]: unknown
}

interface RumRow {
  type?: string
  view_name?: string
  view_loading_type?: string
  resource_type?: string
  resource_url?: string
  resource_duration?: number
  _o2_trace_id?: string
  _o2_span_id?: string
  error_type?: string
  error_source?: string
  error_code?: string
  error_message?: string
  view_first_byte?: number
  view_largest_contentful_paint?: number
  view_cumulative_layout_shift?: number
  view_inp_us?: number | null
  [key: string]: unknown
}

interface LogRow {
  _timestamp?: number
  body?: string
  severity?: string
  severity_number?: number
  log_scope?: string
  http_request_method?: string
  http_response_status_code?: number
  service_name?: string
  service_version?: string
  deployment_environment?: string
  trace_id?: string
  span_id?: string
  [key: string]: unknown
}

const traceRowSchema: z.ZodType<TraceRow> = z.looseObject({
  trace_id: z.string().trim().optional(),
  span_id: z.string().trim().optional(),
  reference_parent_span_id: z.string().trim().optional(),
  operation_name: z.string().trim().optional(),
  http_route: z.string().trim().optional(),
  request_method: z.string().trim().optional(),
  duration: z.number().optional(),
  status_code: z.number().optional(),
  http_response_status_code: z.number().optional(),
  span_status: z.string().trim().optional(),
  start_time: z.number().optional(),
  _timestamp: z.number().optional(),
  service_name: z.string().trim().optional(),
})

const rumRowSchema: z.ZodType<RumRow> = z.looseObject({
  type: z.string().trim().optional(),
  view_name: z.string().trim().optional(),
  view_loading_type: z.string().trim().optional(),
  resource_type: z.string().trim().optional(),
  resource_url: z.string().trim().optional(),
  resource_duration: z.number().optional(),
  error_type: z.string().trim().optional(),
  error_source: z.string().trim().optional(),
  error_code: z.string().trim().optional(),
  error_message: z.string().trim().optional(),
  view_inp_us: z.number().nullish(),
})

// oxlint-disable-next-line zod/prefer-string-schema-with-trim -- raw log message text is verbatim
const plainBodyText = z.string()
const logRowSchema: z.ZodType<LogRow> = z.looseObject({
  _timestamp: z.number().optional(),
  body: plainBodyText,
  severity: z.string().trim().optional(),
  severity_number: z.number().optional(),
  log_scope: z.string().trim().optional(),
  http_request_method: z.string().trim().optional(),
  http_response_status_code: z.number().optional(),
  service_name: z.string().trim().optional(),
  service_version: z.string().trim().optional(),
  deployment_environment: z.string().trim().optional(),
  trace_id: z.string().trim().optional(),
  span_id: z.string().trim().optional(),
})

const recordRowSchema: z.ZodType<Record<string, unknown>> = z.record(z.string(), z.json())
const traceSearchSchema: z.ZodType<SearchResponse<TraceRow>> = z.looseObject({
  hits: z.array(traceRowSchema).optional(),
  total: z.number().optional(),
})
const rumSearchSchema: z.ZodType<SearchResponse<RumRow>> = z.looseObject({
  hits: z.array(rumRowSchema).optional(),
  total: z.number().optional(),
})
const logSearchSchema: z.ZodType<SearchResponse<LogRow>> = z.looseObject({
  hits: z.array(logRowSchema).optional(),
  total: z.number().optional(),
})
const recordSearchSchema: z.ZodType<SearchResponse> = z.looseObject({
  hits: z.array(recordRowSchema).optional(),
  total: z.number().optional(),
})

async function waitForRows<Row extends Record<string, unknown>>(
  envelopeSchema: z.ZodType<SearchResponse<Row>>,
  ctx: O2Context,
  type: 'logs' | 'traces' | 'metrics',
  sql: string,
  startTimeMs: number,
  predicate: (rows: Row[]) => boolean,
  timeoutMs = DATA_TIMEOUT_MS,
): Promise<Row[]> {
  const deadline = Date.now() + timeoutMs
  let lastError = ''
  while (Date.now() < deadline) {
    try {
      const result = await search(ctx, { type, sql, startTimeMs, size: 1000 }, envelopeSchema)
      const rows = result.hits ?? []
      if (predicate(rows)) {
        return rows
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await sleep(2000)
  }
  throw new Error(`no matching ${type} data within ${timeoutMs / 1000}s${lastError === '' ? '' : ` (${lastError})`}`)
}

function stringifyAll(rows: Array<Record<string, unknown>>): string {
  return JSON.stringify(rows)
}

async function scanForbiddenFields(ctx: O2Context, startTimeMs: number): Promise<string[]> {
  const rum = await search(
    ctx,
    {
      type: 'logs',
      sql: 'SELECT * FROM "_rumdata" LIMIT 1000',
      startTimeMs,
      size: 1000,
    },
    rumSearchSchema,
  )
  const keys = new Set<string>()
  for (const row of rum.hits ?? []) {
    for (const key of Object.keys(row)) {
      keys.add(key)
    }
  }
  const forbidden = [
    /^ip$/,
    /^geo_info/,
    /^user_agent/,
    /^device_/,
    /^usr_/,
    /^account_/,
    /^context_/,
    /^request_/,
    /^response_/,
    /^privacy_/,
    /^display_/,
    /^connectivity_/,
    /^container_/,
    /^action_/,
    /^graphql_/,
  ]
  const allowed = new Set([
    'geo_info_country',
    'geo_info_country_iso_code',
    'user_agent_user_agent_family',
    'user_agent_os_family',
    'user_agent_device_family',
  ])
  return [...keys].filter((key) => !allowed.has(key) && forbidden.some((pattern) => pattern.test(key))).sort()
}

async function processTreeRssKb(rootPid: number): Promise<number> {
  const { stdout } = runCommand('ps', ['-axo', 'pid=,ppid=,rss='], { capture: true })
  const children = new Map<number, number[]>()
  const rss = new Map<number, number>()
  for (const line of stdout.split('\n')) {
    const [pidText, ppidText, rssText] = line.trim().split(/\s+/)
    const pid = Number(pidText)
    const ppid = Number(ppidText)
    const rssKb = Number(rssText)
    if (!Number.isFinite(pid) || !Number.isFinite(ppid) || !Number.isFinite(rssKb)) {
      continue
    }
    rss.set(pid, rssKb)
    const list = children.get(ppid) ?? []
    list.push(pid)
    children.set(ppid, list)
  }
  let total = 0
  const queue = [rootPid]
  const seen = new Set<number>()
  while (queue.length > 0) {
    const pid = queue.pop()!
    if (seen.has(pid)) {
      continue
    }
    seen.add(pid)
    total += rss.get(pid) ?? 0
    queue.push(...(children.get(pid) ?? []))
  }
  return total
}

async function loginAsAdmin(page: Page, fx: SmokeFixtures): Promise<void> {
  await page.goto('/admin/signin', { waitUntil: 'networkidle' })
  await page.locator('#identifyForm input[name="email"]').fill(fx.adminEmail)
  await page.locator('#identifyForm button[type="submit"]').click()
  const password = page.locator('#loginForm input[name="password"]')
  await password.waitFor({ state: 'visible', timeout: 15_000 })
  await password.fill(fx.adminPassword)
  await Promise.all([
    page.waitForURL(/\/admin(?:\/|$)/, { timeout: 20_000 }),
    page.locator('#loginForm button[type="submit"]').click(),
  ])
}

async function uploadLargeImage(page: Page, adminOrigin: string, jpeg: Buffer): Promise<number> {
  const base64 = jpeg.toString('base64')
  const clientModulePath = resolveFromRepo('packages/sdk/src/browser/client.ts')
  const resumableModulePath = resolveFromRepo('packages/sdk/src/browser/resumable-upload.ts')
  const primitivesModulePath = resolveFromRepo('packages/api/src/contracts/primitives.ts')
  await page.goto(`${adminOrigin}/admin`, { waitUntil: 'networkidle' })
  const started = Date.now()
  await page.evaluate(
    ({
      base64,
      clientPath,
      resumablePath,
      primitivesPath,
    }: {
      base64: string
      clientPath: string
      resumablePath: string
      primitivesPath: string
    }) => {
      const script = document.createElement('script')
      script.type = 'module'
      script.textContent = `
        import('/@fs' + ${JSON.stringify(clientPath)})
          .then(async (module) => {
            const resumable = await import('/@fs' + ${JSON.stringify(resumablePath)})
            const primitives = await import('/@fs' + ${JSON.stringify(primitivesPath)})
            const bytes = Uint8Array.from(atob(${JSON.stringify(base64)}), (char) => char.charCodeAt(0))
            const file = new File([bytes], 'trace-smoke.jpg', { type: 'image/jpeg' })
            const controller = resumable.createResumableUpload({
              scope: 'admin',
              kind: 'image',
              resume: {
                key: 'trace-smoke:image',
                intent: { kind: 'image', metadata: { kind: 'generic' } },
              },
              create: () =>
                module.orpc.admin.uploads.create({
                  kind: 'image',
                  file: primitives.uploadFileFacts(file),
                  metadata: { kind: 'generic' },
                }),
              complete: (id) => module.orpc.admin.images.upload({ uploadId: id }),
            })
            const result = await controller.start(file)
            window.__kobatoTraceImageUpload = Boolean(result.image)
          })
          .catch((error) => { window.__kobatoTraceImageUploadError = String(error) })
      `
      document.head.appendChild(script)
    },
    {
      base64,
      clientPath: clientModulePath,
      resumablePath: resumableModulePath,
      primitivesPath: primitivesModulePath,
    },
  )
  await page.waitForFunction(
    () =>
      Reflect.get(window, '__kobatoTraceImageUpload') === true ||
      Reflect.get(window, '__kobatoTraceImageUploadError') !== undefined,
    undefined,
    { timeout: 90_000 },
  )
  await page.evaluate(async (resumablePath: string) => {
    type ResumableModule = typeof import('@kobato/sdk/browser/resumable-upload')
    const mod: unknown = await import('/@fs' + resumablePath)
    const isResumableModule = (candidate: unknown): candidate is ResumableModule =>
      typeof candidate === 'object' &&
      candidate !== null &&
      'listPendingResumableUploads' in candidate &&
      typeof candidate.listPendingResumableUploads === 'function' &&
      'discardResumableUpload' in candidate &&
      typeof candidate.discardResumableUpload === 'function'
    if (!isResumableModule(mod)) {
      throw new Error('resumable-upload module missing expected exports')
    }
    const resumable: ResumableModule = mod
    const pending = resumable.listPendingResumableUploads({ scope: 'admin', key: 'trace-smoke:image' })
    for (const record of pending) {
      await resumable.discardResumableUpload(record)
    }
  }, resumableModulePath)
  const error = await page.evaluate(() => {
    const value: unknown = Reflect.get(window, '__kobatoTraceImageUploadError')
    return typeof value === 'string' ? value : ''
  })
  assert(error === '', `image upload failed: ${error}`)
  return Date.now() - started
}

async function saveFromEditor(page: Page, postId: string, fx: SmokeFixtures): Promise<void> {
  await page.goto(`/editor/post/${postId}`, { waitUntil: 'networkidle' })
  const title = page.locator('input[aria-label*="标题"], input[aria-label*="title"]').first()
  await title.waitFor({ state: 'visible', timeout: 20_000 })
  await title.fill(`${fx.title} edited ${fx.search}`)
  const save = page.getByRole('button', { name: /保存草稿|Save draft/ }).first()
  const response = page.waitForResponse(
    (res) =>
      /\/rpc\/admin\/posts\/(?:upsertMeta|saveDraft)$/.test(new URL(res.url()).pathname) &&
      res.request().method() === 'POST',
    { timeout: 30_000 },
  )
  await save.click()
  const result = await response
  assert(result.status() === 200, `editor save returned HTTP ${result.status()}`)
}

interface BrowserSample {
  wallMs: number
  navigationMs: number
  lcpMs: number
}

async function measureBrowserNavigation(
  context: BrowserContext,
  origin: string,
  samples: number,
): Promise<BrowserSample[]> {
  const results: BrowserSample[] = []
  for (let index = 0; index < samples; index += 1) {
    const samplePage = await context.newPage()
    await samplePage.addInitScript(() => {
      Reflect.set(window, '__kobatoTraceLcp', 0)
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          Reflect.set(window, '__kobatoTraceLcp', entry.startTime)
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true })
    })
    const started = Date.now()
    await samplePage.goto(origin, { waitUntil: 'load' })
    await samplePage.waitForTimeout(300)
    const measured = await samplePage.evaluate(() => {
      const lcp: unknown = Reflect.get(window, '__kobatoTraceLcp')
      const navigation = performance.getEntriesByType('navigation')[0]
      return {
        navigationMs: navigation?.duration ?? 0,
        lcpMs: typeof lcp === 'number' ? lcp : 0,
      }
    })
    results.push({ wallMs: Date.now() - started, navigationMs: measured.navigationMs, lcpMs: measured.lcpMs })
    await samplePage.close()
  }
  return results
}

async function ingestUnknownFieldRumEvent(
  state: TraceState,
  rumToken: string,
  fx: SmokeFixtures,
): Promise<{ viewId: string; traceId: string; applicationId: string }> {
  const viewId = randomBytes(12).toString('hex')
  const traceId = randomBytes(16).toString('hex')
  const applicationId = `privacy-probe-${viewId}`
  const payload = {
    type: 'view',
    date: Date.now(),
    application: { id: applicationId },
    service: 'kobato',
    session: { id: randomBytes(12).toString('hex'), type: 'user' },
    view: { id: viewId, name: 'routes/public/home', url: 'http://127.0.0.1/' },
    view_loading_type: 'initial_load',
    view_largest_contentful_paint: 2_000_000,
    view_first_byte: 1_000_000,
    view_loading_time: 3_000_000,
    view_cumulative_layout_shift: 0.25,
    view_performance_inp_duration: 40_000_000,
    _o2: { format_version: 2, trace_id: traceId },
    unknown_secret_field: fx.search,
    context_free_form: fx.sqlValue,
    ip: '203.0.113.9',
    user_agent_os_major: '99',
  }
  const res = await fetch(
    `${state.endpoint}/rum/v1/${state.organization}/rum?o2-api-key=${encodeURIComponent(rumToken)}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    },
  )
  assert(res.status === 202 || res.ok, `direct RUM ingest returned ${res.status}`)
  return { viewId, traceId, applicationId }
}

async function measureServerRequests(origin: string, samples: number): Promise<number[]> {
  const results: number[] = []
  for (let index = 0; index < samples; index += 1) {
    const started = performance.now()
    const res = await fetchManual(origin, { headers: { accept: 'text/html' }, redirect: 'follow' }, 15_000)
    assert(res.ok, `timing request returned ${res.status}`)
    await res.arrayBuffer()
    results.push(performance.now() - started)
  }
  return results
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

function assertAllPositive(values: number[], label: string): void {
  assert(values.length > 0, `${label} has no values`)
  for (const value of values) {
    assert(Number.isFinite(value) && value > 0, `${label} has a non-positive value: ${String(value)}`)
  }
}

interface DashboardPanelQuery {
  query: string
  fields: { stream_type: string }
}

interface DashboardPanel {
  id: string
  queries: DashboardPanelQuery[]
}

function isDashboardPanelQuery(value: unknown): value is DashboardPanelQuery {
  return (
    isRecord(value) &&
    typeof value.query === 'string' &&
    isRecord(value.fields) &&
    typeof value.fields.stream_type === 'string'
  )
}

function isDashboardPanel(value: unknown): value is DashboardPanel {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    Array.isArray(value.queries) &&
    value.queries.every(isDashboardPanelQuery)
  )
}

async function readDashboardPanels(dashboard: string): Promise<DashboardPanel[]> {
  const raw: unknown = JSON.parse(await readFile(observabilityDashboardPath(`${dashboard}.json`), 'utf-8'))
  if (!isRecord(raw) || !Array.isArray(raw.tabs)) {
    throw new Error(`dashboard ${dashboard} has no tabs`)
  }
  const panels: DashboardPanel[] = []
  for (const tab of raw.tabs) {
    if (isRecord(tab) && Array.isArray(tab.panels)) {
      for (const panel of tab.panels) {
        if (isDashboardPanel(panel)) {
          panels.push(panel)
        }
      }
    }
  }
  return panels
}

async function syntheticPanelRow(
  ctx: O2Context,
  dashboard: string,
  panelId: string,
  applicationId: string,
  runStart: number,
): Promise<Record<string, unknown>> {
  const panels = await readDashboardPanels(dashboard)
  const panel = panels.find((entry) => entry.id === panelId)
  assert(panel !== undefined, `missing panel ${panelId}`)
  const query = panel.queries[0]?.query
  assert(query !== undefined, `missing query ${panelId}`)
  const filtered = query.replace("WHERE type = 'view'", `WHERE type = 'view' AND application_id = '${applicationId}'`)
  assert(filtered !== query, `panel ${panelId} has no view filter to scope`)
  const result = await search(
    ctx,
    { type: 'logs', sql: filtered, startTimeMs: runStart, size: 100 },
    recordSearchSchema,
  )
  const row = result.hits?.[0]
  assert(row !== undefined, `panel ${panelId} returned no synthetic row`)
  return row
}

async function panelRow(
  ctx: O2Context,
  dashboard: string,
  panelId: string,
  runStart: number,
): Promise<Record<string, unknown>> {
  const panels = await readDashboardPanels(dashboard)
  const panel = panels.find((entry) => entry.id === panelId)
  assert(panel !== undefined, `missing panel ${panelId}`)
  const query = panel.queries[0]
  assert(query !== undefined, `missing query ${panelId}`)
  const type =
    query.fields.stream_type === 'traces' ? 'traces' : query.fields.stream_type === 'metrics' ? 'metrics' : 'logs'
  const result = await search(ctx, { type, sql: query.query, startTimeMs: runStart, size: 100 }, recordSearchSchema)
  const row = result.hits?.[0]
  assert(row !== undefined, `panel ${panelId} returned no row`)
  return row
}

async function restartOpenObserve(state: TraceState): Promise<void> {
  docker(['start', state.containerName])
  try {
    await waitForOpenObserve(state.endpoint, 90_000)
  } catch {
    docker(['restart', state.containerName])
    await waitForOpenObserve(state.endpoint, 180_000)
  }
}

async function readRumRowsSince(ctx: O2Context, sinceMs: number): Promise<RumRow[]> {
  const result = await search(
    ctx,
    {
      type: 'logs',
      sql: `SELECT * FROM "_rumdata" WHERE _timestamp >= ${sinceMs * 1000} LIMIT 1000`,
      startTimeMs: sinceMs,
      size: 1000,
    },
    rumSearchSchema,
  )
  return result.hits ?? []
}

function rumRowSignature(rows: RumRow[]): string {
  let latest = 0
  for (const row of rows) {
    const timestamp = typeof row._timestamp === 'number' ? row._timestamp : 0
    if (timestamp > latest) {
      latest = timestamp
    }
  }
  return `${rows.length}:${latest}`
}

async function waitForRumQuiescence(
  ctx: O2Context,
  sinceMs: number,
  timeoutMs = 60_000,
  quietMs = 6_000,
): Promise<{ signature: string; quiescedAt: number }> {
  const deadline = Date.now() + timeoutMs
  let signature = ''
  let quietSince = 0
  while (Date.now() < deadline) {
    const rows = await readRumRowsSince(ctx, sinceMs)
    const next = rumRowSignature(rows)
    if (next === signature) {
      if (quietSince === 0) {
        quietSince = Date.now()
      }
      if (Date.now() - quietSince >= quietMs) {
        return { signature: next, quiescedAt: Date.now() }
      }
    } else {
      signature = next
      quietSince = Date.now()
    }
    await sleep(2000)
  }
  throw new Error(`RUM rows did not quiesce within ${timeoutMs / 1000}s (last=${signature})`)
}

async function waitForBrowserRumConsent(
  page: Page,
  expected: 'granted' | 'not-granted',
  timeoutMs = 30_000,
): Promise<void> {
  await page.waitForFunction(
    (expectedConsent) => {
      const state: unknown = Reflect.get(window, Symbol.for('kobato.rum.runtime'))
      return state !== null && typeof state === 'object' && Reflect.get(state, 'consent') === expectedConsent
    },
    expected,
    { timeout: timeoutMs },
  )
}

async function waitForRumStatus(origin: string, expected: boolean, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await new SuiteClient(origin, { timeoutMs: null }).rpc<{ enabled?: unknown }>(
        '/public/observability/rumStatus',
        {},
        { csrfToken: '' },
      )
      const status = await res.json()
      if (res.status === 200 && status.enabled === expected) {
        return
      }
    } catch {}
    await sleep(500)
  }
  throw new Error(`RUM status did not become ${String(expected)} within ${timeoutMs / 1000}s`)
}

async function main(): Promise<void> {
  ensureDocker()
  const runStart = Date.now()
  const tempRoot = await mkdtemp(join(tmpdir(), 'kobato-trace-smoke-'))
  const dataDir = join(tempRoot, 'data')
  await mkdir(dataDir, { recursive: true })
  const configPath = join(tempRoot, 'kobato.config.json')
  const serverLog = join(tempRoot, 'kobato-dev.log')
  const sayakaLog = join(tempRoot, 'sayaka-dev.log')

  const o2Port = await pickFreePort()
  const appPort = await pickFreePort()
  const sayakaPort = await pickFreePort()
  const origin = `http://127.0.0.1:${sayakaPort}`
  const kobatoOrigin = `http://127.0.0.1:${appPort}`
  const fx = fixtures()
  const suffix = randomBytes(4).toString('hex')
  const state = buildState({
    endpoint: `http://127.0.0.1:${o2Port}`,
    port: o2Port,
    containerName: `kobato-trace-smoke-${suffix}`,
    volumeName: `kobato-trace-smoke-${suffix}-data`,
    adminEmail: fx.adminEmail,
    adminPassword: fx.adminPassword,
    applicationId: `kobato-smoke-${suffix}`,
  })

  let server: BootedServer | null = null
  let sayaka: BootedServer | null = null
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null

  const keep = process.env.KOBATO_TRACE_SMOKE_KEEP === '1'
  const failed = (): boolean => checks.some((entry) => !entry.ok)

  await runSmokeSuite({
    title: 'trace smoke',
    results: checks,
    tempRoot: keep ? null : tempRoot,
    failLogLine: `    logs: ${serverLog} / ${sayakaLog}`,
    write: log,
    run: async (ledger) => {
      ledger.track(() => {
        if (!keep && !failed()) {
          stopOpenObserve(state.containerName, true, state.volumeName)
        }
      })
      ledger.track(async () => {
        if (server !== null) {
          await stopDevServerOrFail(server)
        }
      })
      ledger.track(async () => {
        if (sayaka !== null) {
          await stopDevServerOrFail(sayaka)
        }
      })
      ledger.track(async () => {
        await browser?.close().catch(() => undefined)
      })
      log('==> starting throwaway OpenObserve')
      startOpenObserve(state, { corsOrigins: origin })
      await waitForOpenObserve(state.endpoint)
      const ctx = o2Context(state)

      await writeDevConfig(configPath, appPort, dataDir)

      log('==> booting DEV server (migrations)')
      server = await bootKobatoDevServer({ repoRoot: REPO_ROOT, configPath, port: appPort, logPath: serverLog })
      await stopDevServerOrFail(server)
      server = null

      log('==> seeding synthetic admin and settings')
      await seedInstalledInstance(
        join(dataDir, 'kobato.db'),
        { email: fx.adminEmail, passwordHash: bcrypt.hashSync(fx.adminPassword, 4) },
        { title: 'Kobato Trace Smoke', description: 'Synthetic OpenObserve smoke instance', website: origin },
      )

      log('==> booting DEV server (installed)')
      server = await bootKobatoDevServer({ repoRoot: REPO_ROOT, configPath, port: appPort, logPath: serverLog })

      log('==> booting sayaka DEV server (public perimeter)')
      sayaka = await bootSayakaDevServer({
        repoRoot: REPO_ROOT,
        port: sayakaPort,
        kobatoRpcUrl: `${kobatoOrigin}/rpc`,
        logPath: sayakaLog,
      })
      const staged = await stagePost(origin, fx)
      await stageScheduledPost(staged.session, fx)

      log('==> configuring observability through the admin settings surface')
      const connection = await configureObservability(staged.session, state, origin)
      log(
        `    connected to ${state.endpoint} (${connection.organization}, version ${connection.version ?? 'unknown'}); ${connection.provision.status === 'succeeded' ? connection.provision.dashboards : 0} dashboards`,
      )
      const rumToken = await getRumToken(ctx)
      assert(rumToken !== null && rumToken !== '', 'the server did not install a RUM client token')

      log('==> driving Chromium')
      browser = await chromium.launch({ headless: process.env.KOBATO_TRACE_SMOKE_HEADLESS !== '0' })
      const context = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 } })
      const page = await context.newPage()
      const consoleErrors: string[] = []
      const failedResources: string[] = []
      page.on('console', (message: { type: () => string; text: () => string; location: () => { url?: string } }) => {
        if (message.type() === 'error') {
          const location = message.location().url ?? ''
          consoleErrors.push(`${message.text().slice(0, 300)}${location === '' ? '' : ` @ ${location}`}`)
        }
      })
      page.on('requestfailed', (request: { url: () => string; failure: () => { errorText?: string } | null }) => {
        failedResources.push(`${request.url()} ${request.failure()?.errorText ?? 'failed'}`)
      })

      await page.goto(
        `/?email=${encodeURIComponent(fx.email)}&token=${encodeURIComponent(fx.token)}&raw=${encodeURIComponent(fx.rawUrl)}&q=${encodeURIComponent(fx.sqlValue)}`,
        { waitUntil: 'networkidle' },
      )
      await page.waitForFunction(() => typeof window !== 'undefined')

      await page.mouse.move(100, 100)
      await page.waitForTimeout(1500)

      const searchPath = `/search/${encodeURIComponent(fx.search)}?q=${encodeURIComponent(fx.sqlValue)}`
      await page.evaluate((path: string) => {
        window.history.pushState({}, '', path)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }, searchPath)
      await page.waitForTimeout(1500)

      const html = await page.content()
      const tokenMatch =
        /"csrfToken":"([0-9a-f]{64})"/.exec(html) ?? /csrfToken[^0-9a-f]{0,16}([0-9a-f]{64})/.exec(html)
      assert(
        tokenMatch !== null,
        `the document carried no root csrfToken (${new Set(html.match(/[0-9a-f]{64}/g) ?? []).size} 64-hex candidates)`,
      )
      const csrfToken = tokenMatch[1]
      const rpcStatus = await page.evaluate(async (token: string) => {
        const res = await fetch('/rpc/public/content/bootstrap', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf-token': token },
          body: JSON.stringify({ json: {} }),
        })
        return res.status
      }, csrfToken)
      assert(rpcStatus === 200, `browser oRPC bootstrap returned HTTP ${rpcStatus}`)

      await page.evaluate((marker: string) => {
        setTimeout(() => {
          throw new Error(marker)
        }, 0)
      }, fx.error)
      await page.waitForTimeout(1500)

      await page.goto(`/posts/${encodeURIComponent(fx.slug)}?raw=${encodeURIComponent(fx.rawUrl)}`, {
        waitUntil: 'networkidle',
      })
      await page.waitForTimeout(2000)

      log('==> admin login, admin SPA navigation, editor save, image upload, failed request')
      await loginAsAdmin(page, fx)
      await page
        .locator('a[href="/admin/posts"]')
        .first()
        .evaluate((el: HTMLElement) => el.click())
      await page.waitForURL(/\/admin\/posts/, { timeout: 20_000 })
      await saveFromEditor(page, staged.post.id, fx)
      const jpeg = await makeLargeJpeg()
      const imageUploadMs = await uploadLargeImage(page, kobatoOrigin, jpeg)
      const failedResponse = await page.goto(`/posts/${encodeURIComponent(fx.search)}-missing`, {
        waitUntil: 'networkidle',
      })
      assert(failedResponse?.status() === 404, `missing post returned ${failedResponse?.status() ?? 'no response'}`)

      log('==> collecting telemetry-on timing samples')
      await fetchManual(origin, { redirect: 'follow' }, SUITE_FETCH_TIMEOUT_MS).then((res) => res.text())
      const onWarmup = await context.newPage()
      await onWarmup.goto(origin, { waitUntil: 'load' })
      await onWarmup.close()
      const onServerSamples = await measureServerRequests(origin, 5)
      const onBrowserSamples = await measureBrowserNavigation(context, origin, 3)

      log('==> waiting for traces and RUM data in OpenObserve')
      const traceRows = await waitForRows(
        traceSearchSchema,
        ctx,
        'traces',
        `SELECT * FROM "default" WHERE service_name = 'kobato' AND start_time >= ${runStart * 1000} LIMIT 1000`,
        runStart,
        (rows) =>
          rows.some((row) => row.operation_name === 'http.server') &&
          rows.some((row) => row.operation_name === 'orpc.public.content.bootstrap') &&
          rows.some((row) => row.operation_name === 'db.sqlite.query'),
      )

      let rumRows: RumRow[]
      try {
        rumRows = await waitForRows(
          recordSearchSchema,
          ctx,
          'logs',
          `SELECT * FROM "_rumdata" WHERE type IN ('view', 'resource', 'error') LIMIT 1000`,
          runStart,
          (rows) =>
            rows.some((row) => row.type === 'view') &&
            rows.some((row) => row.type === 'resource') &&
            rows.some((row) => row.type === 'error'),
        )
      } catch (error) {
        if (consoleErrors.length > 0) {
          warn(`browser console errors: ${consoleErrors.join(' | ').slice(0, 1000)}`)
        }
        throw error
      }

      const privacyProbe = await ingestUnknownFieldRumEvent(state, rumToken, fx)

      const jobRows = await waitForRows(
        traceSearchSchema,
        ctx,
        'traces',
        `SELECT * FROM "default" WHERE service_name = 'kobato' AND start_time >= ${runStart * 1000} AND operation_name = 'job.run' AND job_task_key = 'scheduled-publish' LIMIT 50`,
        runStart,
        (rows) => rows.length > 0,
      )
      const imageRows = await waitForRows(
        traceSearchSchema,
        ctx,
        'traces',
        `SELECT * FROM "default" WHERE service_name = 'kobato' AND start_time >= ${runStart * 1000} AND operation_name = 'image.worker' LIMIT 50`,
        runStart,
        (rows) => rows.length > 0,
      )

      let metricRows: Array<Record<string, unknown>> = []
      let imageMetricRows: Array<Record<string, unknown>> = []
      let queueMetricRows: Array<Record<string, unknown>> = []
      try {
        imageMetricRows = await waitForRows(
          recordSearchSchema,
          ctx,
          'metrics',
          `SELECT * FROM "${TRACE_METRIC_STREAMS.imageExecutionDurationCount}" LIMIT 100`,
          runStart,
          (rows) => rows.length > 0,
        )
        queueMetricRows = await waitForRows(
          recordSearchSchema,
          ctx,
          'metrics',
          `SELECT * FROM "${TRACE_METRIC_STREAMS.imageQueueDurationCount}" LIMIT 100`,
          runStart,
          (rows) => rows.length > 0,
        )
      } catch {}
      try {
        metricRows = await waitForRows(
          recordSearchSchema,
          ctx,
          'metrics',
          `SELECT * FROM "${TRACE_METRIC_STREAMS.httpServerDurationCount}" LIMIT 1000`,
          runStart,
          (rows) => rows.length > 0,
        )
      } catch {}
      const metricTables = await listStreams(ctx, 'metrics')

      const logStreams = await listStreams(ctx, 'logs')
      assert(
        logStreams.some((stream) => stream.name === LOG_STREAM),
        `no ${LOG_STREAM} stream: ${logStreams.map((stream) => stream.name).join(', ')}`,
      )
      const logRows = await waitForRows(
        logSearchSchema,
        ctx,
        'logs',
        `SELECT * FROM "${LOG_STREAM}" WHERE service_name = 'kobato' AND _timestamp >= ${runStart * 1000} LIMIT 1000`,
        runStart,
        (rows) => rows.some((row) => typeof row.trace_id === 'string' && typeof row.span_id === 'string'),
      )

      log('')
      log('== checks ==')

      await check('settings-driven observability is verified, provisioned and running (P2/P3 chain)', async () => {
        const status = await readObservabilityStatus(staged.session)
        assert(status.runtime.phase === 'running', `runtime phase is ${status.runtime.phase}`)
        assert(status.runtime.lastError === null, `runtime reported ${status.runtime.lastError}`)
        assert(status.verified, 'the saved connection is not verified')
        assert(status.provisioned && status.provisionedCurrent, 'provisioned assets are missing or stale')
        assert(status.version !== null, 'the connection test did not report an OpenObserve version')
        return `phase=${status.runtime.phase} verified=${status.verified} provisionedCurrent=${status.provisionedCurrent} version=${status.version}`
      })

      await check('CSP never exposes the O2 origin (browser RUM relays same-origin)', async () => {
        const res = await fetchManual(origin, { headers: { accept: 'text/html' }, redirect: 'follow' }, 10_000)
        assert(res.ok, `public page returned ${res.status}`)
        const csp = res.headers.get('content-security-policy') ?? ''
        assert(!csp.includes(state.endpoint), 'connect-src must never carry the OpenObserve origin')
        assert(csp.includes("connect-src 'self'"), 'connect-src is missing the self baseline')
        return "connect-src 'self'"
      })

      await check('same-origin intake relay injects the RUM token and forwards', async () => {
        const viewId = randomBytes(12).toString('hex')
        const payload = {
          type: 'view',
          date: Date.now(),
          application: { id: `relay-probe-${viewId}` },
          service: 'kobato',
          session: { id: randomBytes(12).toString('hex'), type: 'user' },
          view: { id: viewId, name: 'routes/public/home', url: `${origin}/` },
          view_loading_type: 'initial_load',
          _o2: { format_version: 2 },
        }
        const res = await fetchManual(
          `${origin}/api/rum/intake/rum/v1/foreign-sdk-org/rum?o2source=browser&o2-api-key=kobato-relay&batch_time=${Date.now()}`,
          {
            method: 'POST',
            headers: { 'content-type': 'text/plain;charset=UTF-8' },
            body: JSON.stringify(payload),
            redirect: 'follow',
          },
          10_000,
        )
        assert(res.status === 202, `the intake relay returned ${res.status}`)
        await waitForRows(
          recordSearchSchema,
          ctx,
          'logs',
          `SELECT * FROM "_rumdata" WHERE view_id = '${viewId}' LIMIT 10`,
          runStart,
          (rows) => rows.some((row) => row.type === 'view'),
        )
        return `view ${viewId} relayed through the app origin (org segment rewritten)`
      })

      await check('server waterfall: Hono → RR → oRPC → SQLite → SSR', () => {
        const names = new Set(traceRows.map((row) => row.operation_name).filter((name) => name !== undefined))
        for (const required of [
          'http.server',
          'rr.document',
          'orpc.public.content.bootstrap',
          'db.sqlite.query',
          'ssr.shell',
        ]) {
          assert(names.has(required), `missing span ${required}`)
        }
        return `${traceRows.length} spans; ${[...names]
          .filter((name) => name !== undefined)
          .slice(0, 12)
          .join(', ')}`
      })

      await check('real admin login, admin SPA navigation, editor save and image upload', () => {
        const names = new Set(traceRows.map((row) => row.operation_name).filter((name) => name !== undefined))
        for (const required of ['orpc.admin.images.upload', 'orpc.admin.posts.upsertMeta']) {
          assert(names.has(required), `missing span ${required}`)
        }
        const adminView = rumRows.find(
          (row) => row.type === 'view' && typeof row.view_name === 'string' && row.view_name.startsWith('routes/admin'),
        )
        const editorView = rumRows.find(
          (row) =>
            row.type === 'view' && typeof row.view_name === 'string' && row.view_name.startsWith('routes/editor'),
        )
        assert(adminView !== undefined, 'no admin RUM view reached OpenObserve')
        assert(editorView !== undefined, 'no editor RUM view reached OpenObserve')
        return `admin=${adminView.view_name}; editor=${editorView.view_name}; imageUpload=${imageUploadMs}ms`
      })

      await check('image processing ran inline in DEV and is a measurable slow operation', () => {
        const image = imageRows.find((row) => row.operation_name === 'image.worker')
        assert(image !== undefined, 'no image.worker span')
        const durationUs = image.duration ?? 0
        assert(durationUs >= 5_000, `image.worker lasted only ${durationUs}µs`)
        return `${(durationUs / 1000).toFixed(1)}ms span (upload round-trip ${imageUploadMs}ms)`
      })

      await check('scheduled content fired a real job.run', () => {
        const job = jobRows.find((row) => row.operation_name === 'job.run')
        assert(job !== undefined, 'no job.run span')
        assert(job.job_task_key === 'scheduled-publish', `unexpected job task ${String(job.job_task_key)}`)
        const name = typeof job.job_name === 'string' ? job.job_name : 'unknown'
        const task = typeof job.job_task_key === 'string' ? job.job_task_key : 'unknown'
        return `${name} / ${task} in ${((job.duration ?? 0) / 1000).toFixed(1)}ms`
      })

      await check('failed request produced a traced 404', () => {
        const failed = traceRows.filter((row) => Number(row.http_response_status_code) === 404)
        assert(failed.length > 0, 'no 404 span reached OpenObserve')
        assert(
          failed.some((row) => row.operation_name === 'http.server') &&
            failed.some((row) => row.operation_name === 'rr.document'),
          '404 did not cover the Hono and React Router spans',
        )
        return `${failed.length} 404 span(s)`
      })

      await check('trace waterfall parent/child links', () => {
        const spanIds = new Set(traceRows.map((row) => row.span_id).filter(Boolean))
        const child = traceRows.find(
          (row) =>
            row.reference_parent_span_id !== undefined &&
            row.reference_parent_span_id !== '' &&
            spanIds.has(row.reference_parent_span_id),
        )
        assert(child !== undefined, 'no span references a parent span in the same result set')
        return `${child?.operation_name} → parent ${child?.reference_parent_span_id}`
      })

      await check('RUM resource carries a matching W3C trace id', () => {
        const traceIds = new Set(traceRows.map((row) => row.trace_id).filter(Boolean))
        const resource = rumRows.find(
          (row) => row.type === 'resource' && typeof row._o2_trace_id === 'string' && traceIds.has(row._o2_trace_id),
        )
        assert(resource !== undefined, 'no RUM resource trace id matches a server trace id')
        const serverSpans = traceRows.filter((row) => row.trace_id === resource?._o2_trace_id)
        assert(
          serverSpans.some((row) => row.operation_name === 'http.server'),
          'matching trace has no http.server span',
        )
        return `${resource?._o2_trace_id} (${serverSpans.length} spans)`
      })

      await check('RUM Web Vitals, resources and SPA views', () => {
        const view = rumRows.find((row) => row.type === 'view' && row.view_first_byte !== undefined)
        assert(view !== undefined, 'no view event with first_byte')
        const lcp = rumRows.some((row) => row.type === 'view' && row.view_largest_contentful_paint !== undefined)
        const cls = rumRows.some((row) => row.type === 'view' && row.view_cumulative_layout_shift !== undefined)
        const inp = rumRows.some((row) => row.type === 'view' && typeof row.view_inp_us === 'number')
        const routeChange = rumRows.some((row) => row.type === 'view' && row.view_loading_type === 'route_change')
        const resources = rumRows.filter((row) => row.type === 'resource')
        assert(resources.length > 0, 'no RUM resource events')
        assert(lcp || cls, 'no LCP/CLS field reached OpenObserve')
        assert(inp, 'no nonzero INP sample reached OpenObserve')
        assert(
          !rumRows.some((row) => row.type === 'view' && row.view_inp_us === 0),
          'a missing interaction was stored as a fake 0 INP sample',
        )
        assert(
          rumRows.some((row) => row.type === 'view' && (row.view_inp_us === null || row.view_inp_us === undefined)),
          'no interaction-free view stored a null INP',
        )
        return `${rumRows.length} RUM rows; lcp=${lcp} inp=${inp} cls=${cls} route_change=${routeChange} resources=${resources.length}`
      })

      await check('sanitized browser error', () => {
        const errors = rumRows.filter((row) => row.type === 'error')
        assert(errors.length > 0, 'no RUM error events reached OpenObserve')
        assert(!stringifyAll(errors).includes(fx.error), 'the raw error message leaked into OpenObserve')
        return `${errors.length} error event(s): ${errors.map((row) => row.error_type ?? '?').join(',')}`
      })

      await check('metrics arrived', () => {
        assert(
          metricTables.some((stream) => stream.name === TRACE_METRIC_STREAMS.httpServerDurationCount),
          'no http.server metric stream',
        )
        assert(metricRows.length > 0, 'no http.server metric rows')
        const eventLoop = metricTables.some((stream) => stream.name === TRACE_METRIC_STREAMS.eventLoopDelay)
        const imageMetrics = metricTables.some(
          (stream) =>
            stream.name === TRACE_METRIC_STREAMS.imageExecutionDurationCount ||
            stream.name === TRACE_METRIC_STREAMS.imageExecutionDurationSum,
        )
        assert(imageMetrics, 'no image execution metric stream')
        assert(imageMetricRows.length > 0, 'no image execution metric rows')
        const queueMetrics = metricTables.some(
          (stream) =>
            stream.name === TRACE_METRIC_STREAMS.imageQueueDurationCount ||
            stream.name === TRACE_METRIC_STREAMS.imageQueueDurationSum,
        )
        assert(queueMetrics, 'no image queue metric stream')
        assert(queueMetricRows.length > 0, 'no image queue metric rows')
        return `${metricRows.length} http metric rows; event_loop_delay=${eventLoop}; image/queue metrics=${imageMetrics}/${queueMetrics}`
      })

      await check('metric rows carry no trace_id/span_id labels', async () => {
        const rows = await waitForRows(
          recordSearchSchema,
          ctx,
          'metrics',
          `SELECT * FROM "${TRACE_METRIC_STREAMS.httpServerDurationCount}" LIMIT 100`,
          runStart,
          (result) => result.length > 0,
        )
        const keys = new Set<string>()
        for (const row of rows) {
          for (const key of Object.keys(row)) {
            keys.add(key)
          }
        }
        const leaked = [...keys].filter((key) => key === 'trace_id' || key === 'span_id')
        assert(leaked.length === 0, `metric rows contain forbidden label columns: ${leaked.join(', ')}`)
        return `${rows.length} metric rows; ${keys.size} columns; no trace_id/span_id (no exemplar channel upstream)`
      })

      await check('metric streams carry delta increments, not cumulative snapshots', async () => {
        const countRows = await waitForRows(
          recordSearchSchema,
          ctx,
          'metrics',
          `SELECT value FROM "${TRACE_METRIC_STREAMS.imageExecutionDurationCount}"`,
          runStart,
          (rows) => rows.length > 0,
        )
        const sumRows = await waitForRows(
          recordSearchSchema,
          ctx,
          'metrics',
          `SELECT value FROM "${TRACE_METRIC_STREAMS.imageExecutionDurationSum}"`,
          runStart,
          (rows) => rows.length > 0,
        )
        const gauge = await search(
          ctx,
          {
            type: 'metrics',
            sql: `SELECT value FROM "${TRACE_METRIC_STREAMS.eventLoopDelay}"`,
            startTimeMs: runStart,
            size: 1000,
          },
          recordSearchSchema,
        )
        const counts = countRows.map((row) => Number(row.value))
        const sums = sumRows.map((row) => Number(row.value))
        assertAllPositive(counts, 'image execution count')
        assertAllPositive(sums, 'image execution sum')
        assert(counts.length <= 5, `image execution count has ${counts.length} points; looks cumulative`)
        assert(sums.length <= 5, `image execution sum has ${sums.length} points; looks cumulative`)
        const totalExecutions = counts.reduce((total, value) => total + value, 0)
        assert(totalExecutions <= 20, `image execution count total ${totalExecutions}; looks cumulative`)
        const collectionWindows = (gauge.hits ?? []).length
        if (collectionWindows >= 2) {
          assert(
            counts.length < collectionWindows,
            `image count points ${counts.length} not fewer than ${collectionWindows} event-loop collections; looks cumulative`,
          )
        }
        return `${counts.length} count / ${sums.length} sum points; ${collectionWindows} collection windows; counts=[${counts.join(',')}]`
      })

      await check('server logs land in the independent kobato_logs stream', () => {
        const stream = logStreams.find((entry) => entry.name === LOG_STREAM)
        assert(stream !== undefined, 'kobato_logs is missing')
        assert(stream.stream_type === 'logs', `kobato_logs is a ${stream.stream_type} stream, not logs`)
        const requiredColumns = [
          'body',
          'severity',
          'severity_number',
          'log_scope',
          'trace_id',
          'span_id',
          'service_name',
          'service_version',
          'deployment_environment',
          'instrumentation_library_name',
        ]
        for (const column of requiredColumns) {
          assert(
            logRows.some((row) => column in row),
            `kobato_logs has no projected column ${column}`,
          )
        }
        const severities = logRows.map((row) => row.severity).filter((value): value is string => value !== undefined)
        const uniqueSeverities = [...new Set(severities)].sort((a, b) => a.localeCompare(b))
        return `${logRows.length} rows in kobato_logs; severities=${uniqueSeverities.join(',')}; ${requiredColumns.length} columns verified`
      })

      await check('HTTP response log correlates with its http.server span by trace and span id', () => {
        const serverSpans = new Map(
          traceRows
            .filter((row) => row.operation_name === 'http.server')
            .map((row) => [`${String(row.trace_id)}:${String(row.span_id)}`, row]),
        )
        const phrases = new Set(['HTTP request completed', 'HTTP request rejected', 'HTTP request failed'])
        const correlated = logRows.find(
          (row) =>
            row.log_scope === 'http' &&
            typeof row.body === 'string' &&
            phrases.has(row.body) &&
            serverSpans.has(`${String(row.trace_id)}:${String(row.span_id)}`),
        )
        assert(correlated !== undefined, 'no HTTP log row shares trace_id AND span_id with an http.server span')
        const span = serverSpans.get(`${String(correlated?.trace_id)}:${String(correlated?.span_id)}`)!
        assert(correlated?.service_name === span.service_name, 'log service_name differs from the trace resource')
        const traceVersion = span.service_service_version ?? span.service_version
        const traceEnvironment = span.service_deployment_environment ?? span.deployment_environment
        assert(
          typeof traceVersion === 'string' && correlated?.service_version === traceVersion,
          `log service_version ${String(correlated?.service_version)} differs from the trace resource ${String(traceVersion)}`,
        )
        assert(
          correlated?.deployment_environment === traceEnvironment,
          `log deployment.environment ${String(correlated?.deployment_environment)} differs from the trace resource ${String(traceEnvironment)}`,
        )
        assert(correlated?.deployment_environment === 'development', 'log deployment.environment is not development')
        return `${String(correlated?.trace_id)}/${String(correlated?.span_id)} ${String(correlated?.body)} (${String(correlated?.http_request_method)} ${String(correlated?.http_response_status_code)})`
      })

      await check('server log rows expose only the closed projected fields', () => {
        const forbiddenKeys = [
          /^req$/,
          /^res$/,
          /^req_id$/,
          /^request_id$/,
          /_headers$/,
          /^url$/,
          /^query$/,
          /^pid$/,
          /^hostname$/,
          /^context$/,
          /^error_message$/,
          /^error_stack$/,
          /^error_cause$/,
          /^msg$/,
          /^response_time$/,
          /^http_route$/,
        ]
        const keys = new Set<string>()
        for (const row of logRows) {
          for (const key of Object.keys(row)) {
            keys.add(key)
          }
        }
        const leakedKeys = [...keys].filter((key) => forbiddenKeys.some((pattern) => pattern.test(key)))
        assert(leakedKeys.length === 0, `forbidden log columns: ${leakedKeys.join(', ')}`)

        const phrases = new Set(['HTTP request completed', 'HTTP request rejected', 'HTTP request failed'])
        for (const row of logRows) {
          if (row.log_scope === 'http') {
            assert(
              typeof row.body === 'string' && phrases.has(row.body),
              `HTTP log body is not one of the fixed phrases: ${String(row.body)}`,
            )
          }
        }

        const text = stringifyAll(logRows)
        for (const { field, value } of fixtureNeedles(fx)) {
          assert(!text.includes(value), `fixture leaked into server logs: ${field}`)
        }
        return `${logRows.length} rows / ${keys.size} columns; no request/response/URL/query/pid/hostname/context/error columns or fixture values`
      })

      await check('retention is 1 day on every relevant stream (dev tooling policy)', async () => {
        const first = await applyRetention(ctx)
        assert(first.streams.length > 0, 'no relevant streams found')
        assert(
          first.streams.some((stream) => stream.name === LOG_STREAM),
          `${LOG_STREAM} is missing from the retention set`,
        )
        const converged = await applyRetention(ctx)
        assert(converged.applied === 0, `retention did not converge: ${converged.applied} stream(s) still wrong`)
        const wrong = converged.streams.filter((stream) => stream.retention !== RETENTION_DAYS)
        assert(wrong.length === 0, `retention still not 1 day: ${wrong.map((stream) => stream.name).join(', ')}`)
        return `${converged.streams.length} streams at 1 day (first pass fixed ${first.applied})`
      })

      await check('unknown RUM fields are deleted by default (fail-closed)', async () => {
        const rows = await waitForRows(
          recordSearchSchema,
          ctx,
          'logs',
          `SELECT * FROM "_rumdata" WHERE view_id = '${privacyProbe.viewId}' LIMIT 10`,
          runStart,
          (result) => result.length > 0,
        )
        assert(rows.length === 1, `expected one probe row, found ${rows.length}`)
        const row = rows[0]
        assert(!('unknown_secret_field' in row), 'unknown_secret_field survived')
        assert(!('context_free_form' in row), 'context_free_form survived')
        assert(!('ip' in row), 'ip survived')
        assert(!('user_agent_os_major' in row), 'user_agent_os_major survived')
        assert(row.view_largest_contentful_paint === 2_000_000, 'safe Web Vital was dropped')
        assert(row.view_inp_us === 40_000, `INP was ${String(row.view_inp_us)}, expected 40000us`)
        assert(row._o2_trace_id === privacyProbe.traceId, 'trace id was dropped')
        const text = JSON.stringify(row)
        assert(!text.includes(fx.search), 'unknown-field fixture leaked')
        assert(!text.includes(fx.sqlValue), 'free-form fixture leaked')
        return `unknown/free-form/ip/user-agent deleted; vitals and _o2_trace_id kept; INP=${String(row.view_inp_us)}us`
      })

      await check('dashboard duration units convert synthetic ns values to µs', async () => {
        const vitals = await syntheticPanelRow(ctx, 'overview', 'ov-vitals', privacyProbe.applicationId, runStart)
        assert(Math.abs(Number(vitals.lcp_us) - 2000) < 0.01, `ov-vitals LCP ${String(vitals.lcp_us)} != 2000us`)
        assert(Math.abs(Number(vitals.inp_us) - 40_000) < 0.01, `ov-vitals INP ${String(vitals.inp_us)} != 40000us`)
        assert(Math.abs(Number(vitals.cls) - 0.25) < 0.001, `ov-vitals CLS ${String(vitals.cls)} != 0.25`)
        const ttfb = await syntheticPanelRow(ctx, 'overview', 'ov-ttfb', privacyProbe.applicationId, runStart)
        assert(Math.abs(Number(ttfb.ttfb_us) - 1000) < 0.01, `ov-ttfb ${String(ttfb.ttfb_us)} != 1000us`)
        const browserVitals = await syntheticPanelRow(ctx, 'browser', 'br-vitals', privacyProbe.applicationId, runStart)
        assert(
          Math.abs(Number(browserVitals.lcp_us) - 2000) < 0.01 && Math.abs(Number(browserVitals.ttfb_us) - 1000) < 0.01,
          'br-vitals units are not µs',
        )
        const views = await syntheticPanelRow(ctx, 'browser', 'br-views', privacyProbe.applicationId, runStart)
        assert(
          Math.abs(Number(views.avg_loading_us) - 3000) < 0.01,
          `br-views loading ${String(views.avg_loading_us)} != 3000us`,
        )
        return 'LCP 2000us, TTFB 1000us, INP 40000us, loading 3000us'
      })

      await check('RUM privacy pipeline is installed and enabled', async () => {
        const functions = await o2Json(ctx, '/functions', o2NameListSchema)
        assert(
          (functions.list ?? []).some((entry) => entry.name === RUM_PRIVACY_FUNCTION_NAME),
          'privacy function missing',
        )
        const pipelines = await o2Json(ctx, '/pipelines', o2NameListSchema)
        const pipeline = (pipelines.list ?? []).find((entry) => entry.name === RUM_PRIVACY_PIPELINE_NAME)
        assert(pipeline !== undefined, 'privacy pipeline missing')
        assert(pipeline?.enabled !== false, 'privacy pipeline is disabled')
        const forbidden = await scanForbiddenFields(ctx, runStart)
        assert(forbidden.length === 0, `forbidden RUM fields stored: ${forbidden.join(', ')}`)
        return 'no ip/geo detail/UA version/device/usr/account/context/request/response fields (coarse geo + UA family allowlisted)'
      })

      await check('dashboard imports resolve', async () => {
        const dashboards = await listDashboards(ctx)
        for (const title of ['Kobato — Overview', 'Kobato — Server', 'Kobato — Browser', 'Kobato — Correlation']) {
          assert(
            dashboards.some((dashboard) => dashboard.title === title),
            `missing dashboard ${title}`,
          )
        }
        return `${dashboards.length} dashboards`
      })

      await check('dashboard panel SQL runs against this smoke data', async () => {
        const files = ['overview', 'server', 'browser', 'correlation']
        const required = new Set([
          'ov-requests',
          'ov-latency',
          'ov-vitals',
          'ov-ttfb',
          'sv-ssr',
          'sv-orpc',
          'sv-db',
          'sv-cache',
          'sv-outbound',
          'sv-image-queue',
          'sv-image-exec',
          'br-views',
          'br-vitals',
          'br-errors',
          'co-spans',
          'co-rum-trace',
          'co-logs',
          'co-slow-requests',
          'sv-log-severity',
          'sv-log-scope',
        ])
        const allowedEmpty = new Set(['ov-errors', 'sv-outbound'])
        const failures: string[] = []
        let ran = 0
        let withRows = 0
        const zeroRows: string[] = []
        for (const file of files) {
          const panels = await readDashboardPanels(file)
          for (const panel of panels) {
            const query = panel.queries[0]
            if (query === undefined) {
              continue
            }
            const type =
              query.fields.stream_type === 'traces'
                ? 'traces'
                : query.fields.stream_type === 'metrics'
                  ? 'metrics'
                  : 'logs'
            try {
              let result = await search(
                ctx,
                {
                  type,
                  sql: query.query,
                  startTimeMs: runStart,
                  size: 100,
                },
                recordSearchSchema,
              )
              if ((result.hits ?? []).length === 0 && required.has(panel.id) && !allowedEmpty.has(panel.id)) {
                await sleep(1500)
                result = await search(
                  ctx,
                  { type, sql: query.query, startTimeMs: runStart, size: 100 },
                  recordSearchSchema,
                )
              }
              ran += 1
              if ((result.hits ?? []).length > 0) {
                withRows += 1
              } else {
                zeroRows.push(panel.id)
                if (required.has(panel.id) && !allowedEmpty.has(panel.id)) {
                  failures.push(`${panel.id}: zero rows`)
                }
              }
            } catch (error) {
              failures.push(`${panel.id}: ${error instanceof Error ? error.message : String(error)}`)
            }
          }
        }
        assert(failures.length === 0, failures.join('; '))
        return `${ran} panel queries ran, ${withRows} returned rows${zeroRows.length === 0 ? '' : ` (zero: ${zeroRows.join(', ')})`}`
      })

      await check('image histogram _sum panels total milliseconds, not averages', async () => {
        const queue = await panelRow(ctx, 'server', 'sv-image-queue', runStart)
        const execution = await panelRow(ctx, 'server', 'sv-image-exec', runStart)
        assert('total_queue_ms' in queue, 'queue panel did not alias sum(value) AS total_queue_ms')
        assert('total_execution_ms' in execution, 'execution panel did not alias sum(value) AS total_execution_ms')
        const queueTotal = Number(queue.total_queue_ms)
        const executionTotal = Number(execution.total_execution_ms)
        assert(Number.isFinite(queueTotal) && queueTotal >= 0, `queue total is ${String(queue.total_queue_ms)}`)
        assert(
          Number.isFinite(executionTotal) && executionTotal > 0,
          `execution total is ${String(execution.total_execution_ms)}, expected > 0ms`,
        )
        return `queue total ${queueTotal}ms (DEV inline 0), execution total ${executionTotal}ms`
      })

      await check('forbidden fixtures absent from traces, metrics and RUM', async () => {
        const haystacks: string[] = [stringifyAll(traceRows)]
        haystacks.push(stringifyAll(rumRows))
        for (const stream of metricTables) {
          try {
            const result = await search(
              ctx,
              {
                type: 'metrics',
                sql: `SELECT * FROM "${stream.name}" LIMIT 1000`,
                startTimeMs: runStart,
                size: 1000,
              },
              recordSearchSchema,
            )
            haystacks.push(stringifyAll(result.hits ?? []))
          } catch {}
        }
        for (const { field, value } of fixtureNeedles(fx)) {
          for (const haystack of haystacks) {
            assert(!haystack.includes(value), `fixture leaked: ${field}`)
          }
        }
        return 'all fixture fields absent (admin credentials, slug, title, search, SQL, raw URL, error)'
      })

      await check('browser console produced no unexpected error', () => {
        const unexpected = consoleErrors.filter(
          (line) =>
            !line.includes('smoke-secret-error') &&
            !line.includes('status of 404') &&
            !/127\.0\.0\.1(?::\d+)?\/images\//.test(line) &&
            !/127\.0\.0\.1(?::\d+)?\/storage\//.test(line),
        )
        if (unexpected.length > 0) {
          warn(`failed resources: ${failedResources.join(' | ').slice(0, 1000)}`)
        }
        assert(unexpected.length === 0, unexpected.join(' | ').slice(0, 500))
        return `${consoleErrors.length} expected console error(s)`
      })

      log('')
      log('== failure isolation ==')

      const outageStart = Date.now()
      await check('site keeps serving while OpenObserve is down', async () => {
        docker(['stop', state.containerName])
        await sleep(1000)
        const durations: number[] = []
        for (let index = 0; index < 30; index += 1) {
          const started = Date.now()
          const res = await fetchManual(`${origin}/`, { redirect: 'follow' }, 10_000)
          durations.push(Date.now() - started)
          assert(res.status < 500, `request ${index} returned ${res.status}`)
        }
        const max = Math.max(...durations)
        assert(max < 3000, `a request took ${max}ms while OpenObserve was down`)
        return `30 requests, max ${max}ms`
      })

      await check('telemetry queue stays bounded during the outage', async () => {
        const pid = server?.child.pid
        assert(pid !== undefined, 'DEV server pid unavailable')
        const before = await processTreeRssKb(pid)
        for (let index = 0; index < 200; index += 1) {
          await fetchManual(`${origin}/`, { redirect: 'follow' }, 10_000)
        }
        const after = await processTreeRssKb(pid)
        const growthMb = Math.max(0, after - before) / 1024
        assert(growthMb < 150, `RSS grew by ${growthMb.toFixed(1)} MB during 200 requests`)
        return `process tree RSS ${((after - before) / 1024).toFixed(1)} MB delta over 200 requests`
      })

      await check('DEV server shuts down cleanly while OpenObserve is down', async () => {
        assert(server !== null, 'DEV server is not running')
        const started = Date.now()
        await stopDevServerOrFail(server)
        server = null
        return `stopped in ${Date.now() - started}ms`
      })

      const o2RestartAt = Date.now()
      await check('OpenObserve restart accepts only new traces and logs', async () => {
        await restartOpenObserve(state)
        server = await bootKobatoDevServer({ repoRoot: REPO_ROOT, configPath, port: appPort, logPath: serverLog })
        await fetchManual(origin, { redirect: 'follow' }, 10_000)
        const after = await waitForRows(
          traceSearchSchema,
          ctx,
          'traces',
          `SELECT * FROM "default" WHERE service_name = 'kobato' AND start_time >= ${o2RestartAt * 1000} LIMIT 200`,
          o2RestartAt,
          (rows) => rows.length > 0,
        )
        const outageWindow = await search(
          ctx,
          {
            type: 'traces',
            sql: `SELECT * FROM "default" WHERE service_name = 'kobato' AND start_time >= ${outageStart * 1000} AND start_time < ${o2RestartAt * 1000} LIMIT 1000`,
            startTimeMs: outageStart,
            endTimeMs: o2RestartAt,
            size: 1000,
          },
          recordSearchSchema,
        )
        assert(after.length > 0, 'no new trace arrived after the restart')
        assert(
          (outageWindow.hits ?? []).length === 0,
          `${outageWindow.hits?.length ?? 0} outage-window spans were replayed after restart`,
        )

        const logsAfter = await waitForRows(
          logSearchSchema,
          ctx,
          'logs',
          `SELECT * FROM "${LOG_STREAM}" WHERE service_name = 'kobato' AND _timestamp >= ${o2RestartAt * 1000} LIMIT 200`,
          o2RestartAt,
          (rows) => rows.length > 0,
        )
        const outageLogs = await search(
          ctx,
          {
            type: 'logs',
            sql: `SELECT * FROM "${LOG_STREAM}" WHERE service_name = 'kobato' AND _timestamp >= ${outageStart * 1000} AND _timestamp < ${o2RestartAt * 1000} LIMIT 1000`,
            startTimeMs: outageStart,
            endTimeMs: o2RestartAt,
            size: 1000,
          },
          recordSearchSchema,
        )
        assert(logsAfter.length > 0, 'no new server log arrived after the restart')
        assert(
          (outageLogs.hits ?? []).length === 0,
          `${outageLogs.hits?.length ?? 0} outage-window log rows were replayed after restart`,
        )
        return `${after.length} new spans, ${logsAfter.length} new log rows; ${outageWindow.hits?.length ?? 0} spans / ${outageLogs.hits?.length ?? 0} logs replayed`
      })

      await check('frontend RUM is withheld when OpenObserve is unavailable at startup', async () => {
        docker(['stop', state.containerName])
        assert(server !== null, 'DEV server is not running')
        await stopDevServerOrFail(server)
        server = await bootKobatoDevServer({ repoRoot: REPO_ROOT, configPath, port: appPort, logPath: serverLog })
        const res = await fetchManual(origin, { redirect: 'follow' }, 10_000)
        assert(res.ok, `public page returned ${res.status} while O2 was offline`)
        const html = await res.text()
        assert(!html.includes('clientToken'), 'frontend RUM bootstrap leaked while O2 was offline')
        assert(!html.includes('o2-api-key'), 'RUM intake marker leaked while O2 was offline')
        const csp = res.headers.get('content-security-policy') ?? ''
        assert(!csp.includes(state.endpoint), 'connect-src kept the O2 origin without a verified gate')
        const relay = await fetchManual(
          `${origin}/api/rum/intake/rum/v1/${state.organization}/rum?o2-api-key=kobato-relay`,
          {
            method: 'POST',
            headers: { 'content-type': 'text/plain;charset=UTF-8' },
            body: '{}',
            redirect: 'follow',
          },
          10_000,
        )
        assert(relay.status === 404, `the intake relay answered ${relay.status} while O2 was offline`)
        return 'server served normally; no frontend bootstrap/CSP RUM origin; relay closed'
      })

      await check('running pipeline tamper stops an open browser and restore resumes it', async () => {
        assert(server !== null, 'DEV server is not running')
        assert(browser !== null, 'browser is not running')
        await restartOpenObserve(state)
        await waitForRumStatus(origin, true, 30_000)
        const openPage = browser.contexts()[0]?.pages()[0] ?? null
        assert(openPage !== null, 'open browser page unavailable')
        await openPage.goto(`${origin}/editor/post/${staged.post.id}`, { waitUntil: 'networkidle' })
        const unsavedInput = openPage.locator('input[aria-label*="标题"], input[aria-label*="title"]').first()
        await unsavedInput.waitFor({ state: 'visible', timeout: 20_000 })
        const unsavedMarker = `unsaved-rum-${suffix}-${Date.now().toString(36)}`
        await unsavedInput.fill(unsavedMarker)
        const unsavedBefore = await unsavedInput.inputValue()
        const documentToken = await openPage.evaluate(() => {
          const token = crypto.randomUUID()
          Reflect.set(window, '__kobatoSmokeDocumentToken', token)
          return token
        })
        await openPage.waitForTimeout(2000)

        const verificationCtx = o2Context(state)
        await upsertFunction(verificationCtx, {
          name: RUM_PRIVACY_FUNCTION_NAME,
          function: '# tampered allowlist — preserve fields, invalid stored hash\n. = .',
          transType: 0,
        })
        await waitForRumStatus(origin, false, 30_000)
        const stoppedAt = Date.now()
        await waitForBrowserRumConsent(openPage, 'not-granted', 30_000)
        const quiescence = await waitForRumQuiescence(ctx, stoppedAt, 60_000)
        await sleep(5000)
        const afterQuiesce = await readRumRowsSince(ctx, stoppedAt)
        assert(
          rumRowSignature(afterQuiesce) === quiescence.signature,
          `RUM rows arrived after quiescence (${quiescence.signature} → ${rumRowSignature(afterQuiesce)})`,
        )

        const restore = await staged.session.client.rpc<{ provisionedFingerprint: string }>(
          '/admin/observability/provision',
          {},
          { csrfToken: staged.session.csrfToken },
        )
        assert(restore.status === 200, `provision restore failed (${restore.status})`)
        const restored = await restore.json()
        assert(restored.provisionedFingerprint !== '', 'provision restore returned no fingerprint')
        await waitForRumStatus(origin, true, 30_000)
        await waitForBrowserRumConsent(openPage, 'granted', 30_000)
        const rumState = await openPage.evaluate(() => {
          const state: unknown = Reflect.get(window, Symbol.for('kobato.rum.runtime'))
          if (state === undefined || state === null) {
            return null
          }
          const status: unknown = Reflect.get(state, 'status')
          const consent: unknown = Reflect.get(state, 'consent')
          const polling: boolean = Reflect.get(state, 'pollTimer') !== null
          const revoked: unknown = Reflect.get(state, 'revokedByGate')
          return { status, consent, polling, revoked }
        })
        const sameDocument = await openPage.evaluate(
          (token) => Reflect.get(window, '__kobatoSmokeDocumentToken') === token,
          documentToken,
        )
        assert(sameDocument, 'RUM recovery reloaded or navigated the open editor document')
        assert(
          openPage.url().includes(`/editor/post/${staged.post.id}`),
          `RUM recovery changed the open editor URL to ${openPage.url()}`,
        )
        const unsavedAfter = await unsavedInput.inputValue()
        assert(
          unsavedAfter === unsavedBefore,
          `RUM recovery changed unsaved editor input (${JSON.stringify(unsavedBefore)} → ${JSON.stringify(unsavedAfter)})`,
        )

        const afterRestore = await waitForRows(
          recordSearchSchema,
          ctx,
          'logs',
          `SELECT * FROM "_rumdata" WHERE _timestamp >= ${quiescence.quiescedAt * 1000} AND type = 'view' LIMIT 1000`,
          quiescence.quiescedAt,
          (rows) =>
            rows.some(
              (row) =>
                row.type === 'view' && typeof row.view_name === 'string' && row.view_name.startsWith('routes/editor'),
            ),
          60_000,
        )
        const resumedEditorView = afterRestore.find(
          (row) =>
            row.type === 'view' && typeof row.view_name === 'string' && row.view_name.startsWith('routes/editor'),
        )
        assert(
          resumedEditorView !== undefined,
          `open browser did not resume RUM after restore without navigation (state=${JSON.stringify(rumState)})`,
        )
        return `quiesced (${quiescence.signature}); same-document startView resumed editor RUM without navigation (${JSON.stringify(rumState)})`
      })

      await check('telemetry on/off overhead comparison recorded', async () => {
        await saveObservabilitySettings(staged.session, { enabled: false })
        await waitForRuntimePhase(staged.session, 'disabled')
        await waitForRumStatus(origin, false, 30_000)
        await fetchManual(origin, { redirect: 'follow' }, SUITE_FETCH_TIMEOUT_MS).then((res) => res.text())
        const offServerSamples = await measureServerRequests(origin, 5)
        assert(browser !== null, 'browser is not running')
        const offContext = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 } })
        const offWarmup = await offContext.newPage()
        await offWarmup.goto(origin, { waitUntil: 'load' })
        await offWarmup.close()
        const offBrowserSamples = await measureBrowserNavigation(offContext, origin, 3)
        await offContext.close()

        await saveObservabilitySettings(staged.session, { enabled: true })
        await waitForRuntimePhase(staged.session, 'running')
        await waitForRumStatus(origin, true, 60_000)

        const round = (values: number[]) => values.map((value) => Math.round(value * 10) / 10)
        const onServerMedian = median(onServerSamples)
        const offServerMedian = median(offServerSamples)
        const onNavMedian = median(onBrowserSamples.map((sample) => sample.navigationMs))
        const offNavMedian = median(offBrowserSamples.map((sample) => sample.navigationMs))
        const onLcpMedian = median(onBrowserSamples.map((sample) => sample.lcpMs))
        const offLcpMedian = median(offBrowserSamples.map((sample) => sample.lcpMs))
        log(`    server on=${JSON.stringify(round(onServerSamples))} off=${JSON.stringify(round(offServerSamples))}`)
        log(
          `    browser nav on=${JSON.stringify(round(onBrowserSamples.map((s) => s.navigationMs)))} off=${JSON.stringify(round(offBrowserSamples.map((s) => s.navigationMs)))}`,
        )
        log(
          `    browser lcp on=${JSON.stringify(round(onBrowserSamples.map((s) => s.lcpMs)))} off=${JSON.stringify(round(offBrowserSamples.map((s) => s.lcpMs)))}`,
        )
        assert(onServerSamples.length === 5 && offServerSamples.length === 5, 'server sample count mismatch')
        assert(onBrowserSamples.length === 3 && offBrowserSamples.length === 3, 'browser sample count mismatch')
        return `server ${onServerMedian.toFixed(1)}→${offServerMedian.toFixed(1)}ms; nav ${onNavMedian.toFixed(1)}→${offNavMedian.toFixed(1)}ms; lcp ${onLcpMedian.toFixed(1)}→${offLcpMedian.toFixed(1)}ms (5 server / 3 browser samples each)`
      })
    },
  })

  if (keep || failed()) {
    warn(
      `kept diagnostics in ${tempRoot}; OpenObserve container ${state.containerName} and volume ${state.volumeName} were kept`,
    )
  }
}

try {
  await main()
} catch (error) {
  warn(errorMessage(error))
  process.exitCode = 1
}
