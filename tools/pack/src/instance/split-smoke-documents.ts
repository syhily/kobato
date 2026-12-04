import type { SmokeContext } from '@kobato/pack/instance/split-smoke-support'

import { fetchManual } from '@kobato/pack/instance/process'
import { check } from '@kobato/pack/instance/split-smoke-support'

export async function runDocumentsPhase(ctx: SmokeContext): Promise<void> {
  let homeEtag: string | null = null
  await check(
    ctx,
    'installed: sayaka / serves the home document with CSP nonce, ETag and relayed __csrf cookie',
    async () => {
      const res = await fetchManual(`${ctx.sayakaOrigin}/`)
      if (res.status !== 200) {
        throw new Error(`got ${res.status}`)
      }
      const body = await res.text()
      const csp = res.headers.get('content-security-policy')
      if (csp === null) {
        throw new Error('no content-security-policy header')
      }
      const headerNonce = /'nonce-([^']+)'/.exec(csp)?.[1]
      if (headerNonce === undefined) {
        throw new Error(`no nonce in CSP: ${csp}`)
      }
      const scriptNonces = [...body.matchAll(/<script[^>]*\snonce="([^"]+)"/g)].map((match) => match[1])
      if (scriptNonces.length === 0) {
        throw new Error('no nonce-bearing <script> tag in the document')
      }
      if (!scriptNonces.every((nonce) => nonce === headerNonce)) {
        throw new Error(`script nonces ${scriptNonces.join(',')} do not match CSP nonce ${headerNonce}`)
      }
      const etag = res.headers.get('etag')
      if (etag === null) {
        throw new Error('no ETag header')
      }
      homeEtag = etag
      ctx.homeHtml = body
      if (!res.headers.getSetCookie().some((cookie) => cookie.startsWith('__csrf='))) {
        throw new Error('no relayed __csrf Set-Cookie on anonymous first contact')
      }
      return `200, nonce ${headerNonce}, ETag ${etag}`
    },
  )
  await check(
    ctx,
    'every /assets/* URL on the home document answers 200 with the one-year fingerprint cache',
    async () => {
      if (ctx.homeHtml === null) {
        throw new Error('skipped: no home document captured')
      }
      const urls = [
        ...new Set([...ctx.homeHtml.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]!)),
      ]
      if (urls.length === 0) {
        throw new Error('no /assets/* references found in the home document')
      }
      for (const url of urls) {
        const res = await fetchManual(`${ctx.sayakaOrigin}${url}`)
        if (res.status !== 200) {
          throw new Error(`${url} answered ${res.status}`)
        }
        const cacheControl = res.headers.get('cache-control') ?? ''
        if (!cacheControl.includes('max-age=31536000')) {
          throw new Error(`${url} Cache-Control is ${cacheControl === '' ? '(none)' : cacheControl}`)
        }
      }
      return `${urls.length} assets, all cached for a year`
    },
  )
  await check(ctx, 'conditional home request returns 304 without a CSP header', async () => {
    if (homeEtag === null) {
      throw new Error('skipped: no ETag captured from the home document')
    }
    const res = await fetch(`${ctx.sayakaOrigin}/`, {
      headers: { 'if-none-match': homeEtag },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status !== 304) {
      throw new Error(`got ${res.status}`)
    }
    if (res.headers.get('content-security-policy') !== null) {
      throw new Error('304 response still carries a content-security-policy header')
    }
    return '304, CSP stripped'
  })
  await check(ctx, '/page/1 redirects to /', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/page/1`)
    const location = res.headers.get('location')
    if (res.status !== 302 || new URL(location ?? '', ctx.sayakaOrigin).pathname !== '/') {
      throw new Error(`got ${res.status} location=${location ?? '(none)'}`)
    }
    return '302 → /'
  })
  await check(
    ctx,
    'home document preloads its critical chunks and carries the inline route-warmup idle script',
    async () => {
      if (ctx.homeHtml === null) {
        throw new Error('skipped: no home document captured')
      }
      const modulepreloadLink =
        /<link\b[^>]*rel="modulepreload"[^>]*href="\/assets\//.test(ctx.homeHtml) ||
        /<link\b[^>]*href="\/assets\/[^"]*"[^>]*rel="modulepreload"/.test(ctx.homeHtml)
      if (!modulepreloadLink) {
        throw new Error('no <link rel="modulepreload" href="/assets/..."> in the home document')
      }
      const warmupScript = [...ctx.homeHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].some(
        ([, attrs, body]) => attrs.includes('nonce="') && body.includes('modulepreload') && body.includes('/assets/'),
      )
      if (!warmupScript) {
        throw new Error('no inline nonce-bearing <script> holding the route-warmup idle loader')
      }
      return 'modulepreload links + inline warmup idle script'
    },
  )
  await check(ctx, '/tags redirects to / (301, served by sayaka)', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/tags`)
    const location = res.headers.get('location')
    if (res.status !== 301 || new URL(location ?? '', ctx.sayakaOrigin).pathname !== '/') {
      throw new Error(`got ${res.status} location=${location ?? '(none)'}`)
    }
    return '301 → /'
  })
  await check(ctx, '/search?q=kobato redirects to /search/kobato (301, served by sayaka)', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/search?q=kobato`)
    const location = res.headers.get('location')
    if (res.status !== 301 || new URL(location ?? '', ctx.sayakaOrigin).pathname !== '/search/kobato') {
      throw new Error(`got ${res.status} location=${location ?? '(none)'}`)
    }
    return '301 → /search/kobato'
  })
  await check(ctx, '/search without a query redirects to / (301, served by sayaka)', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/search`)
    const location = res.headers.get('location')
    if (res.status !== 301 || new URL(location ?? '', ctx.sayakaOrigin).pathname !== '/') {
      throw new Error(`got ${res.status} location=${location ?? '(none)'}`)
    }
    return '301 → /'
  })
  await check(ctx, 'unknown category/tag/post/page slugs answer 404 through sayaka', async () => {
    for (const path of ['/cats/does-not-exist', '/tags/does-not-exist', '/posts/does-not-exist', '/does-not-exist']) {
      const res = await fetchManual(`${ctx.sayakaOrigin}${path}`)
      if (res.status !== 404) {
        throw new Error(`${path} answered ${res.status}, expected 404`)
      }
    }
    return '4 paths, all 404'
  })
  await check(ctx, '/archives and /categories serve 200 with an ETag through sayaka', async () => {
    for (const path of ['/archives', '/categories']) {
      const res = await fetchManual(`${ctx.sayakaOrigin}${path}`)
      if (res.status !== 200) {
        throw new Error(`${path} answered ${res.status}`)
      }
      if (res.headers.get('etag') === null) {
        throw new Error(`${path} carries no ETag header`)
      }
    }
    return '200 + ETag on both'
  })
}
