import type { SmokeContext } from '@kobato/pack/instance/split-smoke-context'

import { fetchManual } from '@kobato/pack/instance/process'
import { check } from '@kobato/pack/instance/split-smoke-context'
import { seedSmokePost } from '@kobato/pack/instance/split-smoke-fixtures'

export async function runSeededPostPhase(ctx: SmokeContext): Promise<void> {
  let seededPostEtag: string | null = null
  await check(ctx, 'admin signin + upsertMeta on kobato seeds a published post', async () => {
    ctx.seededPost = await seedSmokePost(ctx.kobatoOrigin, ctx.adminEmail, ctx.adminPassword)
    return `slug /posts/${ctx.seededPost.slug}`
  })
  await check(ctx, 'seeded post detail at sayaka: 200 with the post title, Content-Language and ETag', async () => {
    if (ctx.seededPost === null) {
      throw new Error('skipped: post seeding failed')
    }
    const res = await fetchManual(`${ctx.sayakaOrigin}/posts/${ctx.seededPost.slug}`)
    if (res.status !== 200) {
      throw new Error(`got ${res.status}`)
    }
    const body = await res.text()
    if (!body.includes(ctx.seededPost.title)) {
      throw new Error(`post title ${ctx.seededPost.title} missing from the detail document`)
    }
    const contentLanguage = res.headers.get('content-language')
    if (contentLanguage === null) {
      throw new Error('no Content-Language header')
    }
    const etag = res.headers.get('etag')
    if (etag === null) {
      throw new Error('no ETag header')
    }
    seededPostEtag = etag
    return `200, Content-Language ${contentLanguage}, ETag ${etag}`
  })
  await check(ctx, 'conditional seeded post request at sayaka returns 304', async () => {
    if (ctx.seededPost === null || seededPostEtag === null) {
      throw new Error('skipped: no seeded post ETag captured')
    }
    const res = await fetch(`${ctx.sayakaOrigin}/posts/${ctx.seededPost.slug}`, {
      headers: { 'if-none-match': seededPostEtag },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status !== 304) {
      throw new Error(`got ${res.status}`)
    }
    return '304'
  })
}
