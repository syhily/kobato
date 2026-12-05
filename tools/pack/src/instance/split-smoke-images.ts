import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { fetchManual } from '@kobato/pack/instance/process'
import { check } from '@kobato/pack/instance/split-smoke-context'
import { postRpc } from '@kobato/pack/instance/split-smoke-probes'
import { createHash } from 'node:crypto'

export async function runImagesPhase(ctx: SmokeContext): Promise<void> {
  await check(
    ctx,
    'branding assets referenced by the home document answer through sayaka with image content types',
    async () => {
      if (ctx.homeHtml === null) {
        throw new Error('skipped: no home document captured')
      }
      const urls = [
        ...new Set(
          [...ctx.homeHtml.matchAll(/(?:src|href)="(\/(?:favicon|logo|apple-touch|images\/icon)[^"]*)"/g)].map(
            (match) => match[1]!,
          ),
        ),
      ]
      if (urls.length === 0) {
        throw new Error('no branding asset references in the home document')
      }
      for (const url of urls) {
        const res = await fetchManual(`${ctx.sayakaOrigin}${url}`)
        if (res.status !== 200) {
          throw new Error(`${url} answered ${res.status}`)
        }
        if ((res.headers.get('content-type') ?? '').startsWith('image/') === false) {
          throw new Error(`${url} content-type ${res.headers.get('content-type')}`)
        }
      }
      return `${urls.length} branding asset(s) 200 with image content types`
    },
  )
  await check(
    ctx,
    '/favicon.svg through sayaka matches the pre-migration kobato bytes, headers, and 304 behavior',
    async () => {
      const res = await fetchManual(`${ctx.sayakaOrigin}/favicon.svg`)
      if (res.status !== 200) {
        throw new Error(`got ${res.status}`)
      }
      if (res.headers.get('content-type') !== 'image/svg+xml') {
        throw new Error(`content-type ${res.headers.get('content-type')}`)
      }
      if (res.headers.get('cache-control') !== 'public, max-age=3600, must-revalidate') {
        throw new Error(`cache-control ${res.headers.get('cache-control')}`)
      }
      const body = await res.arrayBuffer()
      const digest = createHash('sha256').update(new Uint8Array(body)).digest('hex')
      if (digest !== 'e766e1eeb9af8a33ba77619ad85685263623ab4c12973bc5ef96b2b94896087a') {
        throw new Error(`favicon bytes drifted: sha256 ${digest}`)
      }
      const etag = res.headers.get('etag')
      if (etag === null) {
        throw new Error('no etag on the favicon answer')
      }
      const conditional = await fetch(`${ctx.sayakaOrigin}/favicon.svg`, {
        headers: { 'if-none-match': etag },
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      })
      if (conditional.status !== 304) {
        throw new Error(`conditional favicon answered ${conditional.status}`)
      }
      return '200 byte-identical to the captured default svg + conditional 304'
    },
  )
  await check(ctx, '/images/open-graph.png through sayaka answers the captured default branding PNG', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/images/open-graph.png`)
    if (res.status !== 200) {
      throw new Error(`got ${res.status}`)
    }
    if (res.headers.get('content-type') !== 'image/png') {
      throw new Error(`content-type ${res.headers.get('content-type')}`)
    }
    const digest = createHash('sha256')
      .update(new Uint8Array(await res.arrayBuffer()))
      .digest('hex')
    if (digest !== 'c4e02000c9e1a81b665f8f9727d998bbb4f812469e98431f90ed04244fabac36') {
      throw new Error(`default open-graph bytes drifted: sha256 ${digest}`)
    }
    return '200, byte-identical to the captured default'
  })
  await check(
    ctx,
    'OG images for the seeded post and category answer through sayaka byte-identical to their procedure answers',
    async () => {
      if (ctx.seededPost === null) {
        throw new Error('skipped: post seeding failed')
      }
      for (const [path, rpc] of [
        [`/images/og/${ctx.seededPost.slug}.png`, '/public/images/og'],
        [`/images/og/cats/${ctx.seededPost.categorySlug}.png`, '/public/images/og'],
      ] as const) {
        const page = await fetchManual(`${ctx.sayakaOrigin}${path}`)
        if (page.status !== 200) {
          throw new Error(`${path} answered ${page.status}`)
        }
        if (page.headers.get('content-type') !== 'image/png') {
          throw new Error(`${path} content-type ${page.headers.get('content-type')}`)
        }
        if (page.headers.get('cache-control') !== 'public, max-age=3600') {
          throw new Error(`${path} cache-control ${page.headers.get('cache-control')}`)
        }
        const again = await fetchManual(`${ctx.sayakaOrigin}${path}`)
        const againDigest = createHash('sha256')
          .update(new Uint8Array(await again.arrayBuffer()))
          .digest('hex')
        const firstDigest = createHash('sha256')
          .update(new Uint8Array(await page.clone().arrayBuffer()))
          .digest('hex')
        if (againDigest !== firstDigest) {
          throw new Error(`${path} render is not byte-stable`)
        }
        const input = path.includes('/cats/')
          ? { slug: ctx.seededPost.categorySlug, category: true }
          : { slug: ctx.seededPost.slug }
        const wire = await postRpc(ctx.kobatoOrigin, rpc, {}, input)
        if (wire.status !== 200) {
          throw new Error(`${rpc} answered ${wire.status}`)
        }
        const form = await wire.formData()
        const blob = form.get('0')
        if (!(blob instanceof Blob)) {
          throw new TypeError(`${rpc} carried no binary part`)
        }
        const wireBytes = new Uint8Array(await blob.arrayBuffer())
        const pageBytes = new Uint8Array(await page.arrayBuffer())
        if (
          wireBytes.length !== pageBytes.length ||
          createHash('sha256').update(wireBytes).digest('hex') !== createHash('sha256').update(pageBytes).digest('hex')
        ) {
          throw new Error(`${path} body diverged from the ${rpc} answer`)
        }
      }
      return 'post + category OG byte-identical to their procedure answers, byte-stable across renders'
    },
  )
  await check(ctx, 'OG fallback for an unknown slug redirects to the branding open-graph image', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/images/og/does-not-exist.png`)
    const location = res.headers.get('location')
    if (res.status !== 302 || new URL(location ?? '', ctx.sayakaOrigin).pathname !== '/images/open-graph.png') {
      throw new Error(`got ${res.status} location=${location ?? '(none)'}`)
    }
    return '302 → /images/open-graph.png'
  })
  await check(
    ctx,
    'calendar image through sayaka is byte-identical to its procedure answer and answers a conditional 304',
    async () => {
      const page = await fetchManual(`${ctx.sayakaOrigin}/images/calendar/2026/0617.png`)
      if (page.status !== 200) {
        throw new Error(`got ${page.status}`)
      }
      if (page.headers.get('content-type') !== 'image/png') {
        throw new Error(`content-type ${page.headers.get('content-type')}`)
      }
      if (page.headers.get('cache-control') !== 'public, no-cache') {
        throw new Error(`cache-control ${page.headers.get('cache-control')}`)
      }
      if (page.headers.get('content-language') !== 'zh-CN') {
        throw new Error(`content-language ${page.headers.get('content-language')}`)
      }
      const etag = page.headers.get('etag')
      if (etag === null) {
        throw new Error('no etag on the calendar answer')
      }
      const wire = await postRpc(
        ctx.kobatoOrigin,
        '/public/images/calendar',
        {},
        { year: '2026', time: '0617', theme: 'light' },
      )
      const form = await wire.formData()
      const blob = form.get('0')
      if (!(blob instanceof Blob)) {
        throw new TypeError('procedure carried no binary part')
      }
      const wireDigest = createHash('sha256')
        .update(new Uint8Array(await blob.arrayBuffer()))
        .digest('hex')
      const pageDigest = createHash('sha256')
        .update(new Uint8Array(await page.arrayBuffer()))
        .digest('hex')
      if (wireDigest !== pageDigest) {
        throw new Error('calendar body diverged from the procedure answer')
      }
      const conditional = await fetch(`${ctx.sayakaOrigin}/images/calendar/2026/0617.png`, {
        headers: { 'if-none-match': etag },
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      })
      if (conditional.status !== 304 || conditional.headers.get('etag') === null) {
        throw new Error(`conditional calendar answered ${conditional.status}`)
      }
      const dark = await fetchManual(`${ctx.sayakaOrigin}/images/calendar/dark/2026/0617.png`)
      if (dark.status !== 200 || dark.headers.get('etag') === etag) {
        throw new Error(`dark calendar answered ${dark.status} with the light etag`)
      }
      const badDate = await fetchManual(`${ctx.sayakaOrigin}/images/calendar/2026/1332.png`)
      if (badDate.status !== 404) {
        throw new Error(`bad calendar date answered ${badDate.status}`)
      }
      return '200 byte-identical to the procedure answer, conditional 304, dark keyed independently, bad date 404'
    },
  )
  await check(ctx, 'avatar image through sayaka answers the default-avatar redirect for an unknown hash', async () => {
    const res = await fetchManual(`${ctx.sayakaOrigin}/images/avatar/abcdef0123456789.png?s=256`)
    const location = res.headers.get('location')
    if (res.status !== 302 || (location ?? '') !== '/images/default-avatar.png') {
      throw new Error(`got ${res.status} location=${location ?? '(none)'}`)
    }
    const defaultAvatar = await fetchManual(`${ctx.sayakaOrigin}/images/default-avatar.png`)
    if (defaultAvatar.status !== 200 || defaultAvatar.headers.get('content-type') !== 'image/png') {
      throw new Error(`default avatar answered ${defaultAvatar.status}`)
    }
    const noPng = await fetchManual(`${ctx.sayakaOrigin}/images/avatar/abcdef0123456789.jpg`)
    if (noPng.status !== 404) {
      throw new Error(`non-png avatar answered ${noPng.status}`)
    }
    return '302 → /images/default-avatar.png, default served, non-png 404'
  })
}
