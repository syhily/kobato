import { adminLoginInput, csrfTokenOfEnvelope, loginFlowOf, SuiteClient } from '@kobato/pack/instance/client/http'
import { afterEach, describe, expect, it, vi } from 'vitest'

function responseWithCookies(cookies: string[], status = 200): Response {
  return new Response(null, { status, headers: cookies.map((cookie) => ['set-cookie', cookie]) })
}

function envelopeResponse(output: unknown, status = 200): Response {
  return new Response(JSON.stringify({ json: output }), { status })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('instance/client/http — suite client — send', () => {
  it('joins the jar into the cookie header, stores the response cookies, and forces redirect manual', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(responseWithCookies(['sid=abc; Path=/']))
      .mockResolvedValueOnce(responseWithCookies(['flash=1']))
    const client = new SuiteClient('https://kobato.test')

    const first = await client.send('/admin', { headers: { accept: 'text/html' }, redirect: 'follow' })
    await client.send('/admin/settings')

    expect(first.status).toBe(200)
    expect(fetchSpy.mock.calls.at(0)?.[0]).toBe('https://kobato.test/admin')
    const firstInit = fetchSpy.mock.calls.at(0)?.[1]
    expect(firstInit?.redirect).toBe('manual')
    expect(new Headers(firstInit?.headers).get('accept')).toBe('text/html')
    expect(new Headers(firstInit?.headers).get('cookie')).toBeNull()

    expect(fetchSpy.mock.calls.at(1)?.[0]).toBe('https://kobato.test/admin/settings')
    const secondInit = fetchSpy.mock.calls.at(1)?.[1]
    expect(secondInit?.redirect).toBe('manual')
    expect(new Headers(secondInit?.headers).get('cookie')).toBe('sid=abc')

    expect(client.cookieHeader()).toBe('sid=abc; flash=1')
  })

  it('creates a default 10s timeout signal when init.signal is absent', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies([]))
    const client = new SuiteClient('https://kobato.test')

    await client.send('/admin')

    expect(timeoutSpy).toHaveBeenCalledExactlyOnceWith(10_000)
    expect(fetchSpy.mock.calls.at(0)?.[1]?.signal).toBe(timeoutSpy.mock.results.at(0)?.value)
  })

  it('creates no signal at all when timeoutMs is null', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies([]))
    const client = new SuiteClient('https://kobato.test', { timeoutMs: null })

    await client.send('/admin')

    expect(timeoutSpy).not.toHaveBeenCalled()
    expect(fetchSpy.mock.calls.at(0)?.[1]?.signal).toBeUndefined()
  })

  it('posts form fields urlencoded and json bodies with the json content type', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies([]))
    const client = new SuiteClient('https://kobato.test')

    await client.postForm('/account/auth/signin', { email: 'admin@kobato.test', password: 'pw' })
    await client.postJson('/rpc/public/content/bootstrap', { json: {} }, { 'x-csrf-token': 'tok' })

    const formInit = fetchSpy.mock.calls.at(0)?.[1]
    expect(formInit?.method).toBe('POST')
    expect(new Headers(formInit?.headers).get('content-type')).toBe('application/x-www-form-urlencoded')
    expect(formInit?.body).toBe(new URLSearchParams({ email: 'admin@kobato.test', password: 'pw' }).toString())

    const jsonInit = fetchSpy.mock.calls.at(1)?.[1]
    expect(jsonInit?.method).toBe('POST')
    expect(new Headers(jsonInit?.headers).get('content-type')).toBe('application/json')
    expect(new Headers(jsonInit?.headers).get('x-csrf-token')).toBe('tok')
    expect(jsonInit?.body).toBe(JSON.stringify({ json: {} }))
  })
})

describe('instance/client/http — suite client — rpc', () => {
  it('posts the { json: input } envelope with the json content type, csrf and extra headers, and the rpc path', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(responseWithCookies(['sid=abc']))
    const client = new SuiteClient('https://kobato.test')

    const answer = await client.rpc(
      '/public/content/bootstrap',
      { slug: 'hello' },
      {
        csrfToken: 'tok',
        headers: { 'x-forwarded-for': '203.0.113.9' },
      },
    )
    expect(answer.status).toBe(200)
    await expect(answer.json()).resolves.toBeUndefined()

    expect(fetchSpy.mock.calls.at(0)?.[0]).toBe('https://kobato.test/rpc/public/content/bootstrap')
    const init = fetchSpy.mock.calls.at(0)?.[1]
    expect(init?.method).toBe('POST')
    expect(init?.redirect).toBe('manual')
    expect(init?.body).toBe(JSON.stringify({ json: { slug: 'hello' } }))
    const headers = new Headers(init?.headers)
    expect(headers.get('content-type')).toBe('application/json')
    expect(headers.get('x-csrf-token')).toBe('tok')
    expect(headers.get('x-forwarded-for')).toBe('203.0.113.9')
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    expect(client.cookieHeader()).toBe('sid=abc')
  })

  it('sends an empty x-csrf-token header when the csrf token is the empty string', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(envelopeResponse({ enabled: true }))
    const client = new SuiteClient('https://kobato.test')

    const answer = await client.rpc('/public/observability/rumStatus', {}, { csrfToken: '' })

    expect(answer.status).toBe(200)
    const headers = new Headers(fetchSpy.mock.calls.at(0)?.[1]?.headers)
    expect(headers.get('x-csrf-token')).toBe('')
  })

  it('keeps the response body unread for binary procedure answers and hands the response back', async () => {
    const form = new FormData()
    form.append('0', new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }))
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(form, { status: 200 }))
    const client = new SuiteClient('https://kobato.test')

    const answer = await client.rpc('/admin/backup/download', { key: 'p' })
    const binary = await answer.res.formData()
    expect(binary.get('0')).toBeInstanceOf(Blob)
  })

  it('unwraps the envelope json once and answers undefined when the envelope carries no json field', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ json: { ok: 1 } }), { status: 200 }))
    const client = new SuiteClient('https://kobato.test')

    const answer = await client.rpc<{ ok?: number }>('/public/thing', {})
    await expect(answer.json()).resolves.toEqual({ ok: 1 })

    vi.mocked(globalThis.fetch).mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }))
    const empty = await client.rpc('/public/thing', {})
    await expect(empty.json()).resolves.toBeUndefined()
  })

  it('lets the JSON parse error surface for a non-JSON body, as the e2e rpc unwrap always did', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Bad Gateway', { status: 502 }))
    const client = new SuiteClient('https://kobato.test')

    const answer = await client.rpc('/public/thing', {})
    await expect(answer.json()).rejects.toThrow('is not valid JSON')
  })

  it('treats an empty body as an empty envelope and an array body as no envelope', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 200 }))
    const client = new SuiteClient('https://kobato.test')
    const empty = await client.rpc('/public/thing', {})
    await expect(empty.json()).resolves.toBeUndefined()

    vi.mocked(globalThis.fetch).mockResolvedValue(new Response('[1]', { status: 200 }))
    const array = await client.rpc('/public/thing', {})
    await expect(array.json()).rejects.toThrow('not an oRPC envelope')
  })
})

describe('instance/client/http — suite client — bootstrapCsrf and login', () => {
  it('bootstraps the csrf token through the bootstrap procedure envelope', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(envelopeResponse({ csrfToken: 'tok', installState: 'noAdmin' }))
    const client = new SuiteClient('https://kobato.test')

    await expect(client.bootstrapCsrf()).resolves.toBe('tok')

    expect(fetchSpy.mock.calls.at(0)?.[0]).toBe('https://kobato.test/rpc/public/content/bootstrap')
    expect(fetchSpy.mock.calls.at(0)?.[1]?.body).toBe(JSON.stringify({ json: {} }))
  })

  it('names the procedure when bootstrap does not answer 200', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('no', { status: 500 }))
    const client = new SuiteClient('https://kobato.test')

    await expect(client.bootstrapCsrf()).rejects.toThrow('public.content.bootstrap returned 500')
  })

  it('throws when the bootstrap envelope carries no csrf token', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(envelopeResponse({ installState: 'noAdmin' }))
    const client = new SuiteClient('https://kobato.test')

    await expect(client.bootstrapCsrf()).rejects.toThrow('bootstrap carried no csrfToken')
  })

  it('logs in with the admin login input behind the bootstrapped token and answers the flow', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(envelopeResponse({ csrfToken: 'tok' }))
      .mockResolvedValueOnce(envelopeResponse({ type: 'redirect', to: '/admin', message: null }))
    const client = new SuiteClient('https://kobato.test')

    const login = await client.login({ email: 'admin@kobato.test', password: 'pw' })

    expect(login.csrfToken).toBe('tok')
    expect(login.flow).toEqual({ type: 'redirect', to: '/admin', message: null })
    expect(fetchSpy.mock.calls.at(1)?.[0]).toBe('https://kobato.test/rpc/account/auth/login')
    const init = fetchSpy.mock.calls.at(1)?.[1]
    expect(init?.body).toBe(JSON.stringify({ json: adminLoginInput({ email: 'admin@kobato.test', password: 'pw' }) }))
    expect(new Headers(init?.headers).get('x-csrf-token')).toBe('tok')
  })

  it('rejects a login answer that carries no flow result', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(envelopeResponse({ csrfToken: 'tok' }))
      .mockResolvedValueOnce(envelopeResponse({ nonsense: true }))
    const client = new SuiteClient('https://kobato.test')

    await expect(client.login({ email: 'a@b.c', password: 'pw' })).rejects.toThrow(
      'auth flow answered no flow result (HTTP 200)',
    )
  })
})

describe('instance/client/http — suite client — adminCsrf and stagePost', () => {
  it('requires a signed-in /admin before bootstrapping the admin token', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 303 }))
    const client = new SuiteClient('https://kobato.test')

    await expect(client.adminCsrf()).rejects.toThrow('GET /admin returned 303 — is the client signed in?')
    expect(fetchSpy.mock.calls.at(0)?.[0]).toBe('https://kobato.test/admin')
  })

  it('stages a post through upsertMeta, saveDraft and publishLatest with the saved assertions', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(envelopeResponse({ post: { id: 'p1', slug: 'hello' } }))
      .mockResolvedValueOnce(envelopeResponse({ status: 'saved' }))
      .mockResolvedValueOnce(envelopeResponse({ status: 'saved' }))
    const client = new SuiteClient('https://kobato.test')

    const post = await client.stagePost({
      csrfToken: 'tok',
      label: 'post',
      meta: { title: 'T', slug: 'hello', published: true },
      body: { root: {} },
      publishedAt: '2026-01-01T00:00:00.000Z',
    })

    expect(post).toEqual({ id: 'p1', slug: 'hello' })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
    expect(fetchSpy.mock.calls.map((call) => call[0])).toEqual([
      'https://kobato.test/rpc/admin/posts/upsertMeta',
      'https://kobato.test/rpc/admin/posts/saveDraft',
      'https://kobato.test/rpc/admin/posts/publishLatest',
    ])
    expect(fetchSpy.mock.calls.at(0)?.[1]?.body).toBe(
      JSON.stringify({ json: { title: 'T', slug: 'hello', published: true, publishedAt: '2026-01-01T00:00:00.000Z' } }),
    )
    expect(fetchSpy.mock.calls.at(1)?.[1]?.body).toBe(JSON.stringify({ json: { id: 'p1', body: { root: {} } } }))
    expect(fetchSpy.mock.calls.at(2)?.[1]?.body).toBe(
      JSON.stringify({ json: { id: 'p1', body: { root: {} }, publishedAt: '2026-01-01T00:00:00.000Z' } }),
    )
    for (const call of fetchSpy.mock.calls) {
      expect(new Headers(call[1]?.headers).get('x-csrf-token')).toBe('tok')
    }
  })

  it('names the label when a staging step fails', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(envelopeResponse({ post: { id: 'p1', slug: 'hello' } }))
      .mockResolvedValueOnce(envelopeResponse({ status: 'published' }))
    const client = new SuiteClient('https://kobato.test')

    await expect(
      client.stagePost({
        csrfToken: 'tok',
        label: 'scheduled post',
        meta: { slug: 'hello' },
        body: { root: {} },
        publishedAt: '2026-01-01T00:00:00.000Z',
      }),
    ).rejects.toThrow('scheduled post draft save failed (200)')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('answers the step status when a staging step answers non-200 with an empty body', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(envelopeResponse({ post: { id: 'p1', slug: 'hello' } }))
      .mockResolvedValueOnce(new Response('', { status: 502 }))
    const client = new SuiteClient('https://kobato.test')

    await expect(
      client.stagePost({
        csrfToken: 'tok',
        label: 'post',
        meta: { slug: 'hello' },
        body: { root: {} },
        publishedAt: '2026-01-01T00:00:00.000Z',
      }),
    ).rejects.toThrow('post draft save failed (502)')
  })
})

describe('instance/client/http — loginFlowOf', () => {
  it('answers the unwrapped login flow', () => {
    expect(loginFlowOf({ type: 'redirect', to: '/admin', message: null })).toEqual({
      type: 'redirect',
      to: '/admin',
      message: null,
    })
    expect(loginFlowOf({ type: 'error', message: 'no' })).toEqual({
      type: 'error',
      to: null,
      message: 'no',
    })
  })

  it('rejects a non-flow object, an unknown type, and a non-string redirect target', () => {
    expect(loginFlowOf(null)).toBeNull()
    expect(loginFlowOf('flow')).toBeNull()
    expect(loginFlowOf({})).toBeNull()
    expect(loginFlowOf({ type: 'nonsense' })).toBeNull()
    expect(loginFlowOf({ type: 'redirect', to: 42 })).toBeNull()
  })
})

describe('instance/client/http — suite client — csrfTokenOfEnvelope', () => {
  it('extracts the csrfToken from the bootstrap envelope json', () => {
    expect(csrfTokenOfEnvelope({ json: { csrfToken: 'tok', installState: 'noAdmin' } })).toBe('tok')
  })

  it('answers null for a non-envelope, a missing json field, or a non-string token', () => {
    expect(csrfTokenOfEnvelope(null)).toBeNull()
    expect(csrfTokenOfEnvelope('envelope')).toBeNull()
    expect(csrfTokenOfEnvelope({})).toBeNull()
    expect(csrfTokenOfEnvelope({ json: { installState: 'noAdmin' } })).toBeNull()
    expect(csrfTokenOfEnvelope({ json: { csrfToken: 42 } })).toBeNull()
  })
})
