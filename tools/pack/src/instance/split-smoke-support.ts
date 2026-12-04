import type { ExitState } from '@kobato/pack/instance/process'
import type { SmokeDatabases, TempDirs } from '@kobato/pack/instance/temp'
import type { ChildProcess } from 'node:child_process'

import { rateLimitDefaults } from '@kobato/api/floor/settings/rate-limit-defaults'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { raceChildExit, scrubbedParentEnv, watchChildExit, writeLine } from '@kobato/pack/instance/process'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export interface CheckResult {
  name: string
  ok: boolean
  detail: string
}

export interface RunningServer {
  child: ChildProcess
  exitState: ExitState
  port: number
  logPath: string
}

export interface CookieJar {
  header(): string | undefined
  store(res: Response): void
}

export interface SeededPost {
  id: string
  slug: string
  title: string
  scopedSlug: string
  categorySlug: string
  tagSlug: string
}

export interface SmokeContext {
  results: CheckResult[]
  dirs: TempDirs
  databases: SmokeDatabases
  configPath: string
  kobatoEntry: string
  sayakaEntry: string
  kobatoPort: number
  sayakaPort: number
  kobatoOrigin: string
  sayakaOrigin: string
  kobatoLog: string
  sayakaLog: string
  adminEmail: string
  adminPassword: string
  kobato: RunningServer | null
  sayaka: RunningServer | null
  chrome: ChildProcess | null
  homeHtml: string | null
  seededPost: SeededPost | null
}

export const SHUTDOWN_TIMEOUT_MS = 15_000

export const HEADLESS_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const SMOKE_FONT_HASH = 'c'.repeat(64)
export const SMOKE_FONT_BYTES = 'woff2-split-smoke-bytes-0123456789'
export const SMOKE_STORAGE_BYTES =
  'The quick brown fox jumps over the lazy dog — split smoke storage payload 0123456789.'
export const SMOKE_SVG_BODY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">${'<rect width="8" height="8" fill="#0366d6"/><rect width="7" height="7" x="0.5" y="0.5" fill="#f9826c"/>'.repeat(40)}</svg>`

const SMOKE_COVER_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

export async function check(
  ctx: SmokeContext,
  name: string,
  fn: () => string | undefined | Promise<string | undefined>,
): Promise<boolean> {
  try {
    const detail = (await fn()) ?? ''
    ctx.results.push({ name, ok: true, detail })
    writeLine(`  PASS  ${name}${detail === '' ? '' : ` — ${detail}`}`)
    return true
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    ctx.results.push({ name, ok: false, detail })
    writeLine(`  FAIL  ${name} — ${detail}`)
    return false
  }
}

export async function bootNode(
  entry: string,
  args: string[],
  env: Record<string, string>,
  cwd: string,
  port: number,
  logPath: string,
): Promise<RunningServer> {
  const logStream = createWriteStream(logPath, { flags: 'a' })
  const child = spawn(process.execPath, [entry, ...args], {
    cwd,
    env: { ...scrubbedParentEnv(), NODE_ENV: 'production', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout?.pipe(logStream)
  child.stderr?.pipe(logStream)
  return { child, exitState: watchChildExit(child), port, logPath }
}

export async function bootKobato(ctx: SmokeContext): Promise<RunningServer> {
  const server = await bootNode(
    ctx.kobatoEntry,
    ['--config', ctx.configPath],
    {},
    ctx.dirs.cwd,
    ctx.kobatoPort,
    ctx.kobatoLog,
  )
  ctx.kobato = server
  return server
}

export async function stopServer(server: RunningServer): Promise<void> {
  if (server.exitState.exited) {
    return
  }
  server.child.kill('SIGTERM')
  const outcome = await raceChildExit(server.child, server.exitState, SHUTDOWN_TIMEOUT_MS)
  if (outcome.timeout) {
    throw new Error(`server on port ${server.port} did not stop within ${SHUTDOWN_TIMEOUT_MS / 1000}s`)
  }
}

export function stripCsrfTokens(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripCsrfTokens)
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'csrfToken')
        .map(([key, entry]) => [key, stripCsrfTokens(entry)]),
    )
  }
  return value
}

export async function postRpc(
  origin: string,
  path: string,
  headers: Record<string, string> = {},
  input: unknown = {},
): Promise<Response> {
  return fetch(`${origin}/rpc${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ json: input }),
    signal: AbortSignal.timeout(10_000),
  })
}

export function strongEtag(value: string): string {
  return value.startsWith('W/') ? value.slice(2) : value
}

export function restrictResourceRateLimit(databasePath: string): void {
  const restrictive = { ...rateLimitDefaults, resource: { windowSeconds: 60, maxAttempts: 1 } }
  const db = new DatabaseSync(databasePath)
  try {
    db.prepare(
      `INSERT INTO "setting" ("scope", "data", "updated_at", "updated_by")
       VALUES ('blog.rateLimit', ?, ?, NULL)
       ON CONFLICT ("scope") DO UPDATE SET "data" = excluded."data"`,
    ).run(JSON.stringify(restrictive), Date.now())
  } finally {
    db.close()
  }
}

export function disableWebmentionReceive(databasePath: string): void {
  const db = new DatabaseSync(databasePath)
  try {
    db.prepare(
      `INSERT INTO "setting" ("scope", "data", "updated_at", "updated_by")
       VALUES ('blog.webmentions', ?, ?, NULL)
       ON CONFLICT ("scope") DO UPDATE SET "data" = excluded."data"`,
    ).run(JSON.stringify({ webmention: { receiveEnabled: false, displayOnPosts: true } }), Date.now())
  } finally {
    db.close()
  }
}

export function createCookieJar(): CookieJar {
  const cookies = new Map<string, string>()
  return {
    header() {
      if (cookies.size === 0) {
        return undefined
      }
      return [...cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ')
    },
    store(res: Response) {
      for (const setCookie of res.headers.getSetCookie()) {
        const pair = setCookie.split(';')[0] ?? ''
        const eq = pair.indexOf('=')
        if (eq > 0) {
          cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
        }
      }
    },
  }
}

export async function dumpDom(ctx: SmokeContext, origin: string, path: string): Promise<string> {
  const profile = join(ctx.dirs.root, `chrome-${randomBytes(4).toString('hex')}`)
  await mkdir(profile, { recursive: true })
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = spawn(
        HEADLESS_CHROME,
        [
          '--headless=new',
          '--disable-gpu',
          '--no-first-run',
          '--no-default-browser-check',
          `--user-data-dir=${profile}`,
          '--virtual-time-budget=15000',
          '--dump-dom',
          `${origin}${path}`,
        ],
        { detached: true, stdio: ['ignore', 'pipe', 'ignore'] },
      )
      ctx.chrome = child
      let out = ''
      const timer = setTimeout(() => {
        if (child.pid !== undefined) {
          try {
            process.kill(-child.pid, 'SIGKILL')
          } catch {}
        }
        reject(new Error(`headless Chrome timed out after 60s for ${origin}${path}`))
      }, 60_000)
      child.stdout?.on('data', (chunk) => {
        out += chunk
        if (out.length > 32 * 1024 * 1024) {
          clearTimeout(timer)
          if (child.pid !== undefined) {
            try {
              process.kill(-child.pid, 'SIGKILL')
            } catch {}
          }
          reject(new Error(`headless Chrome output exceeded 32 MiB for ${origin}${path}`))
        }
      })
      child.on('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
      child.on('close', () => {
        clearTimeout(timer)
        resolve(out)
      })
    })
  } finally {
    ctx.chrome = null
    await rm(profile, { recursive: true, force: true }).catch(() => undefined)
  }
}

export function assertHydratedSigninForm(dom: string, label: string): string {
  if (!/<html[^>]* lang=/.test(dom)) {
    throw new Error(`${label}: no <html lang=…> element in the dumped DOM`)
  }
  if (dom.includes('animate-pulse')) {
    throw new Error(`${label}: the hydrate fallback splash is still rendered`)
  }
  if (!dom.includes('name="csrf_token"')) {
    throw new Error(`${label}: no hidden csrf_token input — the SPA did not hydrate into the login form`)
  }
  if (!dom.includes('type="submit"')) {
    throw new Error(`${label}: no submit button in the login form`)
  }
  return 'lang element, hydrated login form (csrf_token input + submit), no fallback'
}

export function assertHydratedSetupForm(dom: string, label: string): string {
  if (!/<html[^>]* lang=/.test(dom)) {
    throw new Error(`${label}: no <html lang=…> element in the dumped DOM`)
  }
  if (dom.includes('animate-pulse')) {
    throw new Error(`${label}: the hydrate fallback splash is still rendered`)
  }
  if (!dom.includes('name="setup_token"')) {
    throw new Error(`${label}: no setup_token input — the SPA did not hydrate into the setup-token form`)
  }
  if (!dom.includes('name="csrf_token"')) {
    throw new Error(`${label}: no hidden csrf_token input in the setup form`)
  }
  if (!dom.includes('type="submit"')) {
    throw new Error(`${label}: no submit button in the setup form`)
  }
  if (dom.includes('name="password"')) {
    throw new Error(`${label}: ended on the login form instead of the setup-token form`)
  }
  return 'lang element, hydrated setup-token form (setup_token + csrf_token inputs + submit), no fallback'
}

export async function seedSmokePost(origin: string, email: string, password: string): Promise<SeededPost> {
  const jar = createCookieJar()
  const send = async (path: string, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers)
    const cookie = jar.header()
    if (cookie !== undefined) {
      headers.set('cookie', cookie)
    }
    const res = await fetch(`${origin}${path}`, {
      ...init,
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    jar.store(res)
    return res
  }
  const bootstrap = await send('/rpc/public/content/bootstrap', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ json: {} }),
  })
  if (bootstrap.status !== 200) {
    throw new Error(`bootstrap returned ${bootstrap.status}`)
  }
  const bootEnvelope: unknown = await bootstrap.json()
  const csrfToken =
    isRecord(bootEnvelope) && isRecord(bootEnvelope.json) && typeof bootEnvelope.json.csrfToken === 'string'
      ? bootEnvelope.json.csrfToken
      : null
  if (csrfToken === null) {
    throw new Error('bootstrap carried no csrfToken')
  }
  const login = await send('/rpc/account/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
    body: JSON.stringify({ json: { email, password, redirectTo: '/admin' } }),
  })
  if (login.status !== 200) {
    throw new Error(`account.auth.login returned ${login.status}`)
  }
  const loginEnvelope: unknown = await login.json()
  if (!isRecord(loginEnvelope) || !isRecord(loginEnvelope.json) || loginEnvelope.json.type !== 'redirect') {
    throw new Error('account.auth.login did not answer the redirect flow result')
  }
  const reBootstrap = await send('/rpc/public/content/bootstrap', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ json: {} }),
  })
  if (reBootstrap.status !== 200) {
    throw new Error(`post-login bootstrap returned ${reBootstrap.status}`)
  }
  const reBootEnvelope: unknown = await reBootstrap.json()
  const adminCsrf =
    isRecord(reBootEnvelope) && isRecord(reBootEnvelope.json) && typeof reBootEnvelope.json.csrfToken === 'string'
      ? reBootEnvelope.json.csrfToken
      : null
  if (adminCsrf === null) {
    throw new Error('post-login bootstrap carried no csrfToken')
  }
  const post: SeededPost = {
    id: '',
    slug: `split-smoke-${randomBytes(4).toString('hex')}`,
    title: 'Split Smoke Post',
    scopedSlug: `split-smoke-scoped-${randomBytes(4).toString('hex')}`,
    categorySlug: 'smoke-cat',
    tagSlug: 'smoke-tag',
  }
  const upsert = await send('/rpc/admin/posts/upsertMeta', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': adminCsrf },
    body: JSON.stringify({
      json: {
        title: post.title,
        slug: post.slug,
        summary: 'Split smoke summary',
        cover: SMOKE_COVER_DATA_URI,
        published: true,
        publishedAt: new Date().toISOString(),
      },
    }),
  })
  if (upsert.status !== 200) {
    throw new Error(`upsertMeta returned ${upsert.status}`)
  }
  const envelope: unknown = await upsert.json()
  const created =
    isRecord(envelope) && isRecord(envelope.json) && isRecord(envelope.json.post) ? envelope.json.post : null
  if (created === null || (typeof created.id !== 'string' && typeof created.id !== 'number')) {
    throw new Error('upsertMeta response carried no post id')
  }
  post.id = String(created.id)
  const publish = await send('/rpc/admin/posts/publishLatest', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': adminCsrf },
    body: JSON.stringify({ json: { id: post.id, body: smokeLexicalBody() } }),
  })
  if (publish.status !== 200) {
    throw new Error(`publishLatest returned ${publish.status}`)
  }
  const publishEnvelope: unknown = await publish.json()
  if (!isRecord(publishEnvelope) || !isRecord(publishEnvelope.json) || publishEnvelope.json.status !== 'saved') {
    throw new Error('publishLatest did not save the published revision')
  }
  const categoryUpsert = await send('/rpc/admin/categories/upsert', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': adminCsrf },
    body: JSON.stringify({
      json: { name: 'Smoke Cat', slug: post.categorySlug, cover: SMOKE_COVER_DATA_URI, description: 'Smoke category' },
    }),
  })
  if (categoryUpsert.status !== 200) {
    throw new Error(`admin.categories.upsert returned ${categoryUpsert.status}`)
  }
  const categoryEnvelope: unknown = await categoryUpsert.json()
  const category =
    isRecord(categoryEnvelope) && isRecord(categoryEnvelope.json) && isRecord(categoryEnvelope.json.category)
      ? categoryEnvelope.json.category
      : null
  if (category === null || typeof category.id !== 'string') {
    throw new Error('admin.categories.upsert carried no category id')
  }
  const tagUpsert = await send('/rpc/admin/tags/upsert', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': adminCsrf },
    body: JSON.stringify({ json: { name: 'Smoke Tag', slug: post.tagSlug } }),
  })
  if (tagUpsert.status !== 200) {
    throw new Error(`admin.tags.upsert returned ${tagUpsert.status}`)
  }
  const scoped = await send('/rpc/admin/posts/upsertMeta', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': adminCsrf },
    body: JSON.stringify({
      json: {
        title: 'Split Smoke Scoped Post',
        slug: post.scopedSlug,
        summary: 'Split smoke scoped summary',
        cover: SMOKE_COVER_DATA_URI,
        published: true,
        publishedAt: new Date().toISOString(),
        categoryId: Number(category.id),
        tags: ['Smoke Tag'],
      },
    }),
  })
  if (scoped.status !== 200) {
    throw new Error(`scoped upsertMeta returned ${scoped.status}`)
  }
  const scopedEnvelope: unknown = await scoped.json()
  const scopedPost =
    isRecord(scopedEnvelope) && isRecord(scopedEnvelope.json) && isRecord(scopedEnvelope.json.post)
      ? scopedEnvelope.json.post
      : null
  if (scopedPost === null || (typeof scopedPost.id !== 'string' && typeof scopedPost.id !== 'number')) {
    throw new Error('scoped upsertMeta carried no post id')
  }
  const scopedPublish = await send('/rpc/admin/posts/publishLatest', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': adminCsrf },
    body: JSON.stringify({ json: { id: String(scopedPost.id), body: smokeLexicalBody() } }),
  })
  if (scopedPublish.status !== 200) {
    throw new Error(`scoped publishLatest returned ${scopedPublish.status}`)
  }
  return post
}

export function smokeLexicalBody(): Record<string, unknown> {
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          textFormat: 0,
          textStyle: '',
          children: [
            {
              type: 'extended-text',
              version: 1,
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
              text: 'Split smoke body.',
            },
          ],
        },
      ],
    },
  }
}
