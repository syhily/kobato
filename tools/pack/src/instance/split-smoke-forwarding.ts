import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { fetchManual } from '@kobato/pack/instance/process'
import { check } from '@kobato/pack/instance/split-smoke-context'
import { createCookieJar, postRpc, stripCsrfTokens } from '@kobato/pack/instance/split-smoke-probes'

export async function runForwardingPhase(ctx: SmokeContext): Promise<void> {
  await check(ctx, 'bootstrap RPC through sayaka matches kobato direct', async () => {
    const viaSayaka = await postRpc(ctx.sayakaOrigin, '/public/content/bootstrap')
    const direct = await postRpc(ctx.kobatoOrigin, '/public/content/bootstrap')
    if (viaSayaka.status !== 200 || direct.status !== 200) {
      throw new Error(`sayaka ${viaSayaka.status}, kobato ${direct.status}`)
    }
    const left: unknown = stripCsrfTokens(await viaSayaka.json())
    const right: unknown = stripCsrfTokens(await direct.json())
    if (JSON.stringify(left) !== JSON.stringify(right)) {
      throw new Error('bootstrap payloads differ beyond the volatile csrfToken')
    }
    return 'payloads equal after csrfToken normalisation'
  })

  const promotedJar = createCookieJar()
  const promotedSend = async (path: string, headers: Record<string, string>, input: unknown): Promise<Response> => {
    const full: Record<string, string> = { 'content-type': 'application/json', ...headers }
    const cookie = promotedJar.header()
    if (cookie !== undefined) {
      full.cookie = cookie
    }
    const res = await fetch(`${ctx.sayakaOrigin}/rpc${path}`, {
      method: 'POST',
      headers: full,
      body: JSON.stringify({ json: input }),
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    promotedJar.store(res)
    return res
  }
  let promotedCsrf: string | null = null
  let promotedCommentKey: string | null = null
  await check(ctx, 'promoted interaction procedures: seeded-post comment key resolves through sayaka', async () => {
    if (ctx.seededPost === null) {
      throw new Error('skipped: post seeding failed')
    }
    const boot = await promotedSend('/public/content/bootstrap', {}, {})
    const bootEnvelope: unknown = await boot.json()
    promotedCsrf =
      isRecord(bootEnvelope) && isRecord(bootEnvelope.json) && typeof bootEnvelope.json.csrfToken === 'string'
        ? bootEnvelope.json.csrfToken
        : null
    if (promotedCsrf === null) {
      throw new Error('bootstrap carried no csrfToken')
    }
    const detail = await promotedSend('/public/content/posts/bySlug', {}, { slug: ctx.seededPost.slug })
    const detailEnvelope: unknown = await detail.json()
    const payload =
      isRecord(detailEnvelope) && isRecord(detailEnvelope.json) && isRecord(detailEnvelope.json.payload)
        ? detailEnvelope.json.payload
        : null
    const critical = payload !== null && isRecord(payload.critical) ? payload.critical : null
    promotedCommentKey = critical !== null && typeof critical.commentKey === 'string' ? critical.commentKey : null
    if (promotedCommentKey === null) {
      throw new Error('post detail carried no critical.commentKey')
    }
    return `comment key ${promotedCommentKey}`
  })
  await check(
    ctx,
    'promoted /rpc/public/likes/increase through sayaka: 403 without CSRF, liked with the token',
    async () => {
      if (promotedCsrf === null || promotedCommentKey === null) {
        throw new Error('skipped: no csrf token or comment key')
      }
      const anonymous = await promotedSend('/public/likes/increase', {}, { key: promotedCommentKey })
      if (anonymous.status !== 403) {
        throw new Error(`without a CSRF token got ${anonymous.status}, expected 403`)
      }
      const liked = await promotedSend(
        '/public/likes/increase',
        { 'x-csrf-token': promotedCsrf },
        { key: promotedCommentKey },
      )
      const likedEnvelope: unknown = await liked.json()
      const likedAnswer = isRecord(likedEnvelope) && isRecord(likedEnvelope.json) ? likedEnvelope.json : null
      if (
        liked.status !== 200 ||
        likedAnswer === null ||
        likedAnswer.key !== promotedCommentKey ||
        typeof likedAnswer.likes !== 'number' ||
        likedAnswer.likes < 1 ||
        typeof likedAnswer.token !== 'string'
      ) {
        throw new Error(`with the token got ${liked.status}, expected the liked answer with a fresh token`)
      }
      const validated = await promotedSend(
        '/public/likes/validate',
        { 'x-csrf-token': promotedCsrf },
        { key: promotedCommentKey, token: likedAnswer.token },
      )
      const validatedEnvelope: unknown = await validated.json()
      const validAnswer =
        isRecord(validatedEnvelope) && isRecord(validatedEnvelope.json) ? validatedEnvelope.json : null
      if (validated.status !== 200 || validAnswer === null || validAnswer.valid !== true) {
        throw new Error(`likes.validate with the fresh token got ${validated.status}`)
      }
      return `403 without CSRF, 200 liked (${likedAnswer.likes}), token validates`
    },
  )
  await check(
    ctx,
    'the pre-promotion /rpc/account/likes/increase no longer matches through sayaka (404 behind a valid token)',
    async () => {
      if (promotedCsrf === null || promotedCommentKey === null) {
        throw new Error('skipped: no csrf token or comment key')
      }
      const stale = await promotedSend(
        '/account/likes/increase',
        { 'x-csrf-token': promotedCsrf },
        { key: promotedCommentKey },
      )
      if (stale.status !== 404) {
        throw new Error(`got ${stale.status}, expected 404 for the retired account URL`)
      }
      return '404 behind a valid CSRF token'
    },
  )
  await check(
    ctx,
    'promoted /rpc/public/notifications/unreadCount through sayaka answers the same viewer-session 401 without a session',
    async () => {
      if (promotedCsrf === null) {
        throw new Error('skipped: no csrf token')
      }
      const unauthorized = await promotedSend('/public/notifications/unreadCount', { 'x-csrf-token': promotedCsrf }, {})
      if (unauthorized.status !== 401) {
        throw new Error(`got ${unauthorized.status}, expected 401 for an anonymous viewer`)
      }
      return '401 behind a valid CSRF token and no session'
    },
  )
  await check(
    ctx,
    'forwarded /admin/signin: one CSP bound to its own script nonces, unique Link entries, entry chunk reachable',
    async () => {
      const res = await fetchManual(`${ctx.sayakaOrigin}/admin/signin`)
      if (res.status !== 200) {
        throw new Error(`got ${res.status}`)
      }
      const body = await res.text()
      const csp = res.headers.get('content-security-policy')
      if (csp === null) {
        throw new Error('no content-security-policy header')
      }
      if ((csp.match(/default-src/g) ?? []).length !== 1) {
        throw new Error(`expected exactly one CSP policy, got: ${csp}`)
      }
      const headerNonce = /'nonce-([^']+)'/.exec(csp)?.[1]
      const scriptNonces = [...body.matchAll(/<script[^>]*\snonce="([^"]+)"/g)].map((match) => match[1])
      if (headerNonce === undefined || scriptNonces.length === 0) {
        throw new Error('no CSP nonce or no nonce-bearing <script> tag in the document')
      }
      if (!scriptNonces.every((nonce) => nonce === headerNonce)) {
        throw new Error(`script nonces ${scriptNonces.join(',')} do not match CSP nonce ${headerNonce}`)
      }
      const link = res.headers.get('link')
      if (link !== null) {
        const entries = link.split(',').map((entry) => entry.trim())
        if (new Set(entries).size !== entries.length) {
          throw new Error(`duplicated Link header entries: ${link}`)
        }
      }
      const entryChunks = [
        ...new Set([...body.matchAll(/(?:src|href)="(\/admin\/assets\/[^"]*entry\.client[^"]*)"/g)].map((m) => m[1]!)),
      ]
      if (entryChunks.length === 0) {
        throw new Error('no entry.client chunk referenced by the signin document')
      }
      for (const url of entryChunks) {
        const asset = await fetchManual(`${ctx.sayakaOrigin}${url}`)
        if (asset.status !== 200) {
          throw new Error(`${url} answered ${asset.status} through sayaka`)
        }
      }
      return `single CSP, nonce ${headerNonce}, ${entryChunks.length} entry chunk(s) 200 through sayaka`
    },
  )
}
