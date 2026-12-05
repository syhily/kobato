import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { fetchManual } from '@kobato/pack/instance/process'
import { check } from '@kobato/pack/instance/split-smoke-context'
import { postRpc, strongEtag } from '@kobato/pack/instance/split-smoke-probes'

export async function runSyndicationPhase(ctx: SmokeContext): Promise<void> {
  let feedEtag: string | null = null
  await check(
    ctx,
    'feeds served by sayaka are byte-identical to the public.feeds procedure answers (all, atom, category, tag)',
    async () => {
      if (ctx.seededPost === null) {
        throw new Error('skipped: post seeding failed')
      }
      const cases = [
        { path: '/feed', rpc: '/public/feeds/rss', input: {} },
        { path: '/feed/atom', rpc: '/public/feeds/atom', input: {} },
        {
          path: `/cats/${ctx.seededPost.categorySlug}/feed`,
          rpc: '/public/feeds/rss',
          input: { category: ctx.seededPost.categorySlug },
        },
        {
          path: `/tags/${ctx.seededPost.tagSlug}/feed/atom`,
          rpc: '/public/feeds/atom',
          input: { tag: ctx.seededPost.tagSlug },
        },
      ]
      for (const item of cases) {
        const page = await fetchManual(`${ctx.sayakaOrigin}${item.path}`)
        if (page.status !== 200) {
          throw new Error(`${item.path} answered ${page.status}`)
        }
        const wire = await postRpc(ctx.kobatoOrigin, item.rpc, {}, item.input)
        if (wire.status !== 200) {
          throw new Error(`${item.rpc} answered ${wire.status}`)
        }
        const envelope: unknown = await wire.json()
        const answer = isRecord(envelope) && isRecord(envelope.json) ? envelope.json : null
        if (
          answer === null ||
          answer.kind !== 'ok' ||
          typeof answer.body !== 'string' ||
          typeof answer.etag !== 'string' ||
          typeof answer.contentType !== 'string'
        ) {
          throw new Error(`${item.rpc} did not answer an ok resource signal`)
        }
        if (page.headers.get('content-type') !== answer.contentType) {
          throw new Error(
            `${item.path} content-type ${page.headers.get('content-type')}, procedure named ${answer.contentType}`,
          )
        }
        const pageBody = await page.text()
        if (pageBody !== answer.body) {
          throw new Error(`${item.path} body diverged from the ${item.rpc} answer`)
        }
        if (page.headers.get('etag') === null || strongEtag(page.headers.get('etag')!) !== strongEtag(answer.etag)) {
          throw new Error(`${item.path} etag ${page.headers.get('etag')} vs procedure ${answer.etag}`)
        }
        if (answer.body.includes(ctx.seededPost.scopedSlug) === false) {
          throw new Error(`${item.path} body does not contain the category/tag-scoped post`)
        }
      }
      const fresh = await fetchManual(`${ctx.sayakaOrigin}/feed`)
      feedEtag = fresh.headers.get('etag')
      return '4 feeds byte-identical to their procedure answers (200 etags arrive as the weak form of the strong tag)'
    },
  )
  await check(ctx, 'conditional feed request at sayaka answers 304 with the etag', async () => {
    if (feedEtag === null) {
      throw new Error('skipped: no feed ETag captured')
    }
    const res = await fetch(`${ctx.sayakaOrigin}/feed`, {
      headers: { 'if-none-match': feedEtag },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status !== 304) {
      throw new Error(`got ${res.status}`)
    }
    if (res.headers.get('etag') === null) {
      throw new Error('304 carries no etag')
    }
    return '304 with etag'
  })
  await check(ctx, '/sitemap.xml served by sayaka matches the public.sitemap.xml procedure answer', async () => {
    const page = await fetchManual(`${ctx.sayakaOrigin}/sitemap.xml`)
    if (page.status !== 200) {
      throw new Error(`got ${page.status}`)
    }
    const wire = await postRpc(ctx.kobatoOrigin, '/public/sitemap/xml')
    if (wire.status !== 200) {
      throw new Error(`procedure answered ${wire.status}`)
    }
    const envelope: unknown = await wire.json()
    const answer = isRecord(envelope) && isRecord(envelope.json) ? envelope.json : null
    if (answer === null || answer.kind !== 'ok' || typeof answer.body !== 'string') {
      throw new Error('procedure did not answer an ok resource signal')
    }
    const body = await page.text()
    if (body !== answer.body || !body.includes('<urlset')) {
      throw new Error('sitemap body diverged from the procedure answer')
    }
    if (page.headers.get('content-type') !== 'application/xml; charset=utf-8') {
      throw new Error(`content-type ${page.headers.get('content-type')}`)
    }
    if (
      page.headers.get('etag') === null ||
      strongEtag(page.headers.get('etag')!) !== strongEtag(String(answer.etag))
    ) {
      throw new Error('sitemap etag diverged from the procedure answer')
    }
    return 'body, content type, and etag match'
  })
  await check(ctx, 'a feed for an unknown scope answers 404 through sayaka', async () => {
    for (const path of ['/cats/does-not-exist/feed', '/tags/does-not-exist/feed/atom']) {
      const res = await fetchManual(`${ctx.sayakaOrigin}${path}`)
      if (res.status !== 404) {
        throw new Error(`${path} answered ${res.status}, expected 404`)
      }
    }
    return '2 scopes, both 404'
  })
  await check(ctx, '/robots.txt served by sayaka answers the same body and headers kobato answered', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/robots.txt`)
    if (res.status !== 200) {
      throw new Error(`got ${res.status}`)
    }
    const body = await res.text()
    if (body !== 'User-agent: *\nAllow: /\nSitemap: http://127.0.0.1/sitemap.xml') {
      throw new Error(`body drifted: ${JSON.stringify(body)}`)
    }
    if (res.headers.get('content-type') !== 'text/plain; charset=utf-8') {
      throw new Error(`content-type ${res.headers.get('content-type')}`)
    }
    if (res.headers.get('cache-control') !== 'public, max-age=3600, must-revalidate') {
      throw new Error(`cache-control ${res.headers.get('cache-control')}`)
    }
    if (res.headers.get('etag') !== null) {
      throw new Error('robots.txt must not carry an etag')
    }
    return '200, byte-identical body, text/plain + one-hour revalidation, no etag'
  })
  await check(
    ctx,
    '/manifest.webmanifest served by sayaka answers the same body and headers kobato answered',
    async () => {
      const res = await fetchManual(`${ctx.sayakaOrigin}/manifest.webmanifest`)
      if (res.status !== 200) {
        throw new Error(`got ${res.status}`)
      }
      const body = await res.text()
      const expected =
        '{"name":"Kobato Smoke","short_name":"Kobato Smoke","lang":"zh-CN","icons":[{"src":"/images/icon-192.png","type":"image/png","sizes":"192x192"},{"src":"/images/icon-512.png","type":"image/png","sizes":"512x512"}],"display":"standalone","theme_color":"#ffffff","background_color":"#ffffff"}'
      if (body !== expected) {
        throw new Error(`body drifted: ${body}`)
      }
      if (res.headers.get('content-type') !== 'application/json; charset=utf-8') {
        throw new Error(`content-type ${res.headers.get('content-type')}`)
      }
      if (res.headers.get('cache-control') !== 'public, no-cache') {
        throw new Error(`cache-control ${res.headers.get('cache-control')}`)
      }
      if (res.headers.get('content-language') !== 'zh-CN') {
        throw new Error(`content-language ${res.headers.get('content-language')}`)
      }
      const etag = res.headers.get('etag')
      if (etag === null || !/^[0-9a-f]{32}$/.test(strongEtag(etag).replaceAll('"', ''))) {
        throw new Error(`etag ${etag ?? '(none)'}`)
      }
      return '200, byte-identical body, json + no-cache + zh-CN + strong etag'
    },
  )
}
