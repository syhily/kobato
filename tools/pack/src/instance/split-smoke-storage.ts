import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { fetchManual } from '@kobato/pack/instance/process'
import { check } from '@kobato/pack/instance/split-smoke-context'
import {
  SMOKE_FONT_BYTES,
  SMOKE_FONT_HASH,
  SMOKE_STORAGE_BYTES,
  SMOKE_SVG_BODY,
} from '@kobato/pack/instance/split-smoke-fixtures'

export async function runStoragePhase(ctx: SmokeContext): Promise<void> {
  await check(
    ctx,
    'embedded font through sayaka streams with immutable caching, exact ranges, a conditional 304, and a 416',
    async () => {
      const path = `/fonts/embedded/${SMOKE_FONT_HASH}/chunk-001.woff2`
      const page = await fetchManual(`${ctx.sayakaOrigin}${path}`)
      if (page.status !== 200) {
        throw new Error(`got ${page.status}`)
      }
      if (page.headers.get('content-type') !== 'font/woff2') {
        throw new Error(`content-type ${page.headers.get('content-type')}`)
      }
      if (page.headers.get('cache-control') !== 'public, max-age=31536000, immutable, no-transform') {
        throw new Error(`cache-control ${page.headers.get('cache-control')}`)
      }
      if (page.headers.get('accept-ranges') !== 'bytes' || page.headers.get('x-content-type-options') !== 'nosniff') {
        throw new Error('media header profile incomplete')
      }
      const body = await page.text()
      if (body !== SMOKE_FONT_BYTES) {
        throw new Error(`body drifted: ${JSON.stringify(body)}`)
      }
      const range = await fetch(`${ctx.sayakaOrigin}${path}`, {
        headers: { range: 'bytes=0-4' },
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      })
      if (
        range.status !== 206 ||
        range.headers.get('content-range') !== `bytes 0-4/${SMOKE_FONT_BYTES.length}` ||
        (await range.text()) !== 'woff2'
      ) {
        throw new Error(`range answered ${range.status} range=${range.headers.get('content-range')}`)
      }
      const etag = page.headers.get('etag')
      const conditional = await fetch(`${ctx.sayakaOrigin}${path}`, {
        headers: { 'if-none-match': etag ?? '' },
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      })
      if (conditional.status !== 304) {
        throw new Error(`conditional font answered ${conditional.status}`)
      }
      const unsatisfiable = await fetch(`${ctx.sayakaOrigin}${path}`, {
        headers: { range: 'bytes=99999-' },
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      })
      if (
        unsatisfiable.status !== 416 ||
        unsatisfiable.headers.get('content-range') !== `bytes */${SMOKE_FONT_BYTES.length}`
      ) {
        throw new Error(`unsatisfiable range answered ${unsatisfiable.status}`)
      }
      const malformed = await fetchManual(`${ctx.sayakaOrigin}/fonts/embedded/abc123/result.css`)
      if (malformed.status !== 400) {
        throw new Error(`malformed font key answered ${malformed.status}`)
      }
      const missing = await fetchManual(`${ctx.sayakaOrigin}/fonts/embedded/${'b'.repeat(64)}/result.css`)
      if (missing.status !== 404) {
        throw new Error(`missing font package answered ${missing.status}`)
      }
      return `200 immutable stream, 206 slice, 304, 416 bytes */${SMOKE_FONT_BYTES.length}, 400 malformed, 404 missing`
    },
  )
  await check(ctx, 'storage object through sayaka streams with ranges and keeps the namespace allowlist', async () => {
    const path = '/storage/images/split-smoke.jpg'
    const page = await fetchManual(`${ctx.sayakaOrigin}${path}`)
    if (page.status !== 200) {
      throw new Error(`got ${page.status}`)
    }
    if (page.headers.get('content-type') !== 'image/jpeg') {
      throw new Error(`content-type ${page.headers.get('content-type')}`)
    }
    const body = await page.text()
    if (body !== SMOKE_STORAGE_BYTES) {
      throw new Error(`body drifted: ${JSON.stringify(body)}`)
    }
    const range = await fetch(`${ctx.sayakaOrigin}${path}`, {
      headers: { range: 'bytes=4-19' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    const rangeText = await range.text()
    if (range.status !== 206 || rangeText !== 'quick brown fox ') {
      throw new Error(`range answered ${range.status} body=${JSON.stringify(rangeText)}`)
    }
    const etag = page.headers.get('etag')
    const conditional = await fetch(`${ctx.sayakaOrigin}${path}`, {
      headers: { 'if-none-match': etag ?? '' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    if (conditional.status !== 304) {
      throw new Error(`conditional storage answered ${conditional.status}`)
    }
    const private_ = await fetchManual(`${ctx.sayakaOrigin}/storage/backup/secret.gz`)
    if (private_.status !== 404) {
      throw new Error(`private namespace answered ${private_.status}`)
    }
    const missing = await fetchManual(`${ctx.sayakaOrigin}/storage/images/absent.jpg`)
    if (missing.status !== 404) {
      throw new Error(`missing object answered ${missing.status}`)
    }
    return '200 immutable stream, 206 slice, 304, private namespace 404, missing object 404'
  })
  await check(
    ctx,
    'a compressible ≥1 KiB storage svg through sayaka arrives uncompressed with a strong ETag and 304 revalidation',
    async () => {
      const path = '/storage/branding/smoke-logo.svg'
      const page = await fetchManual(`${ctx.sayakaOrigin}${path}`)
      if (page.status !== 200) {
        throw new Error(`got ${page.status}`)
      }
      if (page.headers.get('content-encoding') !== null) {
        throw new Error(`Content-Encoding ${page.headers.get('content-encoding')}`)
      }
      if (page.headers.get('content-type') !== 'image/svg+xml') {
        throw new Error(`content-type ${page.headers.get('content-type')}`)
      }
      const etag = page.headers.get('etag')
      if (etag === null || etag.startsWith('W/') || !etag.startsWith('"') || !etag.endsWith('"')) {
        throw new Error(`etag ${etag ?? '(none)'} is not strong quoted`)
      }
      const body = await page.text()
      if (body !== SMOKE_SVG_BODY) {
        throw new Error('body drifted from the seeded svg bytes')
      }
      const conditional = await fetch(`${ctx.sayakaOrigin}${path}`, {
        headers: { 'if-none-match': etag },
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      })
      if (conditional.status !== 304) {
        throw new Error(`conditional svg answered ${conditional.status}`)
      }
      return `200 uncompressed, strong ${etag}, byte-identical, 304 on revalidation`
    },
  )
}
