import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { createCookieJar, type CookieJar } from '@kobato/pack/instance/cookie-jar'
import { fetchManual, SUITE_FETCH_TIMEOUT_MS } from '@kobato/pack/instance/process'
import z from 'zod'

export interface SuiteClientOptions {
  readonly timeoutMs?: number | null
}

export interface RpcOptions {
  readonly csrfToken?: string
  readonly headers?: Record<string, string>
}

export interface RpcAnswer<T> {
  readonly status: number
  readonly res: Response
  json(): Promise<T>
}

export interface LoginFlow {
  type: 'redirect' | 'error' | 'success'
  to: string | null
  message: string | null
}

export interface LoginAnswer {
  res: Response
  csrfToken: string
  flow: LoginFlow
}

export interface StagedPost {
  id: string
  slug: string
}

export interface StagePostInput {
  readonly csrfToken: string
  readonly label: string
  readonly meta: Record<string, unknown>
  readonly body: Record<string, unknown>
  readonly publishedAt: string
}

export function csrfTokenOfEnvelope(envelope: unknown): string | null {
  return isRecord(envelope) ? csrfTokenOf(envelope.json) : null
}

function csrfTokenOf(output: unknown): string | null {
  return isRecord(output) && typeof output.csrfToken === 'string' ? output.csrfToken : null
}

export function loginFlowOf(json: unknown): LoginFlow | null {
  if (!isRecord(json)) {
    return null
  }
  if (
    (json.type !== 'redirect' && json.type !== 'error' && json.type !== 'success') ||
    (json.type === 'redirect' && typeof json.to !== 'string')
  ) {
    return null
  }
  return {
    type: json.type,
    to: typeof json.to === 'string' ? json.to : null,
    message: typeof json.message === 'string' ? json.message : null,
  }
}

export function adminLoginInput(credentials: { email: string; password: string }): {
  email: string
  password: string
  redirectTo: string
} {
  return { email: credentials.email, password: credentials.password, redirectTo: '/admin' }
}

export class SuiteClient {
  private readonly jar: CookieJar
  private readonly timeoutMs: number | null

  constructor(
    readonly origin: string,
    options: SuiteClientOptions = {},
  ) {
    this.jar = createCookieJar()
    this.timeoutMs = options.timeoutMs !== undefined ? options.timeoutMs : SUITE_FETCH_TIMEOUT_MS
  }

  cookieHeader(): string | undefined {
    return this.jar.header()
  }

  send(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers)
    const cookie = this.jar.header()
    if (cookie !== undefined) {
      headers.set('cookie', cookie)
    }
    return fetchManual(`${this.origin}${path}`, { ...init, headers, redirect: 'manual' }, this.timeoutMs).then(
      (res) => {
        this.jar.store(res)
        return res
      },
    )
  }

  get(path: string, init: Omit<RequestInit, 'method'> = {}): Promise<Response> {
    return this.send(path, { ...init, method: 'GET' })
  }

  postForm(path: string, fields: Record<string, string>): Promise<Response> {
    return this.send(path, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    })
  }

  postJson(path: string, body: unknown, extraHeaders?: Record<string, string>): Promise<Response> {
    return this.send(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
    })
  }

  rpc<T>(path: string, input: unknown, options: RpcOptions = {}): Promise<RpcAnswer<T>> {
    const extraHeaders: Record<string, string> = {}
    if (options.csrfToken !== undefined) {
      extraHeaders['x-csrf-token'] = options.csrfToken
    }
    if (options.headers !== undefined) {
      Object.assign(extraHeaders, options.headers)
    }
    return this.postJson(`/rpc${path}`, { json: input }, extraHeaders).then((response) => ({
      status: response.status,
      res: response,
      json: () => unwrapRpcJson<T>(response, path),
    }))
  }

  async bootstrapCsrf(): Promise<string> {
    const answer = await this.rpc('/public/content/bootstrap', {})
    if (answer.status !== 200) {
      throw new Error(`public.content.bootstrap returned ${answer.status}`)
    }
    const token = csrfTokenOf(await answer.json())
    if (token === null) {
      throw new Error('bootstrap carried no csrfToken')
    }
    return token
  }

  async login(credentials: { email: string; password: string }): Promise<LoginAnswer> {
    const csrfToken = await this.bootstrapCsrf()
    const answer = await this.rpc('/account/auth/login', adminLoginInput(credentials), { csrfToken })
    const flow = loginFlowOf(await answer.json())
    if (flow === null) {
      throw new Error(`auth flow answered no flow result (HTTP ${answer.res.status})`)
    }
    return { res: answer.res, csrfToken, flow }
  }

  async adminCsrf(): Promise<string> {
    const admin = await this.get('/admin')
    if (admin.status !== 200) {
      throw new Error(`GET /admin returned ${admin.status} — is the client signed in?`)
    }
    return this.bootstrapCsrf()
  }

  async stagePost(input: StagePostInput): Promise<StagedPost> {
    const options = { csrfToken: input.csrfToken }
    const upsert = await this.rpc<{ post: { id: string | number; slug: string } }>(
      '/admin/posts/upsertMeta',
      { ...input.meta, publishedAt: input.publishedAt },
      options,
    )
    if (upsert.status !== 200) {
      throw new Error(`${input.label} upsert failed (${upsert.status})`)
    }
    const upserted = await upsert.json()
    const post = { id: String(upserted.post.id), slug: upserted.post.slug }
    const draft = await this.rpc<{ status: string }>(
      '/admin/posts/saveDraft',
      { id: post.id, body: input.body },
      options,
    )
    if (draft.status !== 200) {
      throw new Error(`${input.label} draft save failed (${draft.status})`)
    }
    const draftJson = await draft.json()
    if (draftJson.status !== 'saved') {
      throw new Error(`${input.label} draft save failed (${draft.status})`)
    }
    const published = await this.rpc<{ status: string }>(
      '/admin/posts/publishLatest',
      { id: post.id, body: input.body, publishedAt: input.publishedAt },
      options,
    )
    if (published.status !== 200) {
      throw new Error(`${input.label} publish failed (${published.status})`)
    }
    const publishedJson = await published.json()
    if (publishedJson.status !== 'saved') {
      throw new Error(`${input.label} publish failed (${published.status})`)
    }
    return post
  }
}

const rpcEnvelopeSchema = z.looseObject({ json: z.json().optional() })

function isRpcPayload<T>(value: unknown, ..._witness: readonly T[]): value is T {
  const t = typeof value
  return value === undefined || value === null || t === 'string' || t === 'number' || t === 'boolean' || t === 'object'
}

async function unwrapRpcJson<T>(res: Response, path: string): Promise<T> {
  const text = await res.clone().text()
  const parsed: unknown = text.length === 0 ? {} : JSON.parse(text)
  if (!isRecord(parsed)) {
    throw new Error(`rpc ${path}: response is not an oRPC envelope`)
  }
  const envelope = rpcEnvelopeSchema.safeParse(parsed)
  if (!envelope.success) {
    throw new Error(`rpc ${path}: response is missing the oRPC json field`)
  }
  const json: unknown = envelope.data.json
  if (!isRpcPayload<T>(json)) {
    throw new Error(`rpc ${path}: response json field is invalid`)
  }
  return json
}

export async function getPublicCsrfToken(client: SuiteClient, path: string): Promise<string> {
  const res = await client.get(path)
  if (res.status !== 200) {
    throw new Error(`GET ${path} returned ${res.status}`)
  }
  const html = await res.text()
  const unique = [...new Set(html.match(/[0-9a-f]{64}/g) ?? [])]
  if (unique.length !== 1) {
    throw new Error(`expected exactly one 64-hex CSRF token on ${path}, found ${unique.length}`)
  }
  return unique[0]
}
