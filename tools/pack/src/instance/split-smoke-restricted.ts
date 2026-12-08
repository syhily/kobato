import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { rateLimitDefaults } from '@kobato/api/floor/settings/rate-limit-defaults'
import { SUITE_FETCH_TIMEOUT_MS, fetchManual } from '@kobato/pack/instance/process'
import { seedSetting } from '@kobato/pack/instance/seed'
import { waitForServerHttp } from '@kobato/pack/instance/server-process'
import { stopServerOrFail } from '@kobato/pack/instance/smoke-suite'
import { bootKobato } from '@kobato/pack/instance/split-smoke-boot'
import { check } from '@kobato/pack/instance/split-smoke-context'
import { probeRpc } from '@kobato/pack/instance/split-smoke-probes'
import { DatabaseSync } from 'node:sqlite'

const DISABLED_WEBMENTION_BODY = '{"error":{"message":"This endpoint no longer accepts webmentions"}}'

const RESTRICTIVE_RESOURCE_RATE_LIMIT = { ...rateLimitDefaults, resource: { windowSeconds: 60, maxAttempts: 1 } }
const WEBMENTIONS_RECEIVE_DISABLED = { webmention: { receiveEnabled: false, displayOnPosts: true } }

export async function runRestrictedPhase(ctx: SmokeContext): Promise<void> {
  const previous = ctx.kobato
  if (previous === null) {
    throw new Error('kobato never booted')
  }
  await stopServerOrFail(previous)
  const db = new DatabaseSync(ctx.databases.database)
  try {
    seedSetting(db, 'rateLimit', RESTRICTIVE_RESOURCE_RATE_LIMIT)
    seedSetting(db, 'webmentions', WEBMENTIONS_RECEIVE_DISABLED)
  } finally {
    db.close()
  }
  const kobato = await bootKobato(ctx)
  const restrictedHealth = await waitForServerHttp(`${ctx.kobatoOrigin}/health`, kobato.exitState)
  if (restrictedHealth.status !== 200) {
    throw new Error(`expected kobato /health 200 after rate-limit restart, got ${restrictedHealth.status}`)
  }

  await check(
    ctx,
    'resource rate limit keys on the visitor address sayaka forwards (untrusted-peer header spoofing is ignored, covered at unit level)',
    async () => {
      const first = await probeRpc(ctx.sayakaOrigin, '/public/content/archives')
      if (first.status !== 200) {
        throw new Error(`first archives request got ${first.status}`)
      }
      const second = await probeRpc(ctx.sayakaOrigin, '/public/content/archives')
      if (second.status !== 429) {
        throw new Error(`second archives request got ${second.status}, expected 429 (loopback bucket exhausted)`)
      }
      const proxied = await probeRpc(ctx.sayakaOrigin, '/public/content/archives', { 'x-forwarded-for': '203.0.113.9' })
      if (proxied.status !== 200) {
        throw new Error(`request with X-Forwarded-For 203.0.113.9 got ${proxied.status}, expected a fresh bucket`)
      }
      const proxiedAgain = await probeRpc(ctx.sayakaOrigin, '/public/content/archives', {
        'x-forwarded-for': '203.0.113.9',
      })
      if (proxiedAgain.status !== 429) {
        throw new Error(`second 203.0.113.9 request got ${proxiedAgain.status}, expected 429 (own bucket)`)
      }
      const direct = await probeRpc(ctx.kobatoOrigin, '/public/content/archives', {
        'x-forwarded-for': '198.51.100.23',
      })
      if (direct.status !== 200) {
        throw new Error(`direct kobato request with X-Forwarded-For got ${direct.status}, expected a fresh bucket`)
      }
      return 'loopback bucket exhausted; 203.0.113.9 forwarded through sayaka gets and exhausts its own bucket'
    },
  )
  await check(ctx, 'POST /webmention through sayaka answers the captured 410 once receiving is disabled', async () => {
    const res = await fetchManual(
      `${ctx.sayakaOrigin}/webmention`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          source: 'https://sender.example/blog/mentioning',
          target: 'http://127.0.0.1/x',
        }).toString(),
      },
      SUITE_FETCH_TIMEOUT_MS,
    )
    if (res.status !== 410 || (await res.text()) !== DISABLED_WEBMENTION_BODY) {
      throw new Error(`disabled receive answered ${res.status}`)
    }
    return '410 Gone, byte-identical body'
  })
}
