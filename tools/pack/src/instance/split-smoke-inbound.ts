import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { SUITE_FETCH_TIMEOUT_MS, fetchManual } from '@kobato/pack/instance/process'
import { check } from '@kobato/pack/instance/split-smoke-context'

const INVALID_WEBMENTION_BODY =
  '{"error":{"message":"Invalid webmention request: source and target must be valid http(s) URLs"}}'
const OVERSIZED_WEBMENTION_BODY = '{"error":{"message":"Payload too large"}}'
const RUM_DISABLED_BODY = '{"error":{"message":"RUM intake is disabled"}}'
const RUM_COMPRESSED_BODY = '{"error":{"message":"Compressed RUM batches are not accepted"}}'

export async function runInboundPhase(ctx: SmokeContext): Promise<void> {
  await check(ctx, 'POST /webmention through sayaka answers the same bodies kobato answered', async () => {
    if (ctx.seededPost === null) {
      throw new Error('skipped: post seeding failed')
    }
    const formPost = (params: Record<string, string>, body?: string): Promise<Response> =>
      fetchManual(
        `${ctx.sayakaOrigin}/webmention`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: body ?? new URLSearchParams(params).toString(),
        },
        SUITE_FETCH_TIMEOUT_MS,
      )
    const invalid = await formPost({ source: 'not-a-url', target: `http://127.0.0.1/posts/${ctx.seededPost.slug}` })
    if (invalid.status !== 400 || (await invalid.text()) !== INVALID_WEBMENTION_BODY) {
      throw new Error(`invalid form answered ${invalid.status}`)
    }
    const accepted = await formPost({
      source: 'https://sender.example/blog/mentioning',
      target: `http://127.0.0.1/posts/${ctx.seededPost.slug}`,
    })
    if (accepted.status !== 202 || (await accepted.text()) !== '{"status":"pending"}') {
      throw new Error(`valid mention answered ${accepted.status}`)
    }
    const queued = await formPost({
      source: 'https://sender.example/blog/mentioning',
      target: 'http://127.0.0.1/posts/does-not-exist',
    })
    const queuedPayload: unknown = await queued.json()
    const queuedDescriptor =
      isRecord(queuedPayload) && isRecord(queuedPayload.error) && isRecord(queuedPayload.error.descriptor)
        ? queuedPayload.error.descriptor
        : null
    if (
      queued.status !== 404 ||
      queuedDescriptor === null ||
      queuedDescriptor.messageKey !== 'webmentions.error.targetNotFound'
    ) {
      throw new Error(`unknown target answered ${queued.status}`)
    }
    const oversized = await formPost({ source: 'a', target: 'b' }, 'x'.repeat(20 * 1024))
    if (oversized.status !== 413 || (await oversized.text()) !== OVERSIZED_WEBMENTION_BODY) {
      throw new Error(`oversized form answered ${oversized.status}`)
    }
    return 'invalid 400, valid 202 pending, unknown target 404, oversized 413 — byte-identical bodies'
  })
  await check(ctx, 'RUM intake through sayaka answers the captured disabled 404 and the compressed 415', async () => {
    const rumPost = (init: RequestInit): Promise<Response> =>
      fetchManual(
        `${ctx.sayakaOrigin}/api/rum/intake/rum/v1/default/rum?o2-api-key=forged`,
        { ...init, method: 'POST' },
        SUITE_FETCH_TIMEOUT_MS,
      )
    const disabled = await rumPost({ body: '{"type":"view"}' })
    if (
      disabled.status !== 404 ||
      disabled.headers.get('cache-control') !== 'no-store' ||
      (await disabled.text()) !== RUM_DISABLED_BODY
    ) {
      throw new Error(`relay-inactive intake answered ${disabled.status}`)
    }
    const compressed = await rumPost({ body: '{}', headers: { 'content-encoding': 'gzip' } })
    if (
      compressed.status !== 415 ||
      compressed.headers.get('cache-control') !== 'no-store' ||
      (await compressed.text()) !== RUM_COMPRESSED_BODY
    ) {
      throw new Error(`compressed intake answered ${compressed.status}`)
    }
    return '404 no-store while the relay is inactive, 415 no-store for a gzip batch'
  })
}
