import { RESERVED_CACHE_BUCKETS } from '@kobato/api/floor/settings/cache-bucket'
import { CACHE_DECLARATIONS, FIXED_CACHE_PREFIXES } from '@kobato/api/floor/settings/cache-registry'
import { makeTranslator } from '@kobato/api/tests/utils/i18n'
import { describe, expect, it } from 'vitest'

const tZhCN = makeTranslator('zh-CN')
const tEnUS = makeTranslator('en-US')

describe('settings/cache-registry — neutral metadata', () => {
  it('keeps every machine id, prefix and tunable flag', () => {
    expect(CACHE_DECLARATIONS.map((entry) => entry.id)).toContain('og')
    expect(CACHE_DECLARATIONS.find((entry) => entry.id === 'og')?.defaultPrefix).toBe('og:')
    expect(CACHE_DECLARATIONS.find((entry) => entry.id === 'feed')?.tunable).toBe(false)
    expect(FIXED_CACHE_PREFIXES).toContain('feed:xml:')
  })

  it('declares the local image variant bucket as a fixed thirty-day bucket', () => {
    const variants = CACHE_DECLARATIONS.find((entry) => entry.id === 'imageVariant')
    expect(variants).toMatchObject({
      defaultPrefix: 'image-variant:',
      defaultTtlSeconds: 60 * 60 * 24 * 30,
      tunable: false,
    })
    expect(FIXED_CACHE_PREFIXES).toContain('image-variant:')
    expect(tZhCN(variants!.labelId)).toBe('本地图片变体缓存')
    expect(tEnUS(variants!.descriptionId, { prefix: 'image-variant:' })).toContain('image-variant:<key>:<source etag>')
  })

  it('resolves each label per locale', () => {
    const og = CACHE_DECLARATIONS.find((entry) => entry.id === 'og')
    expect(og).toBeDefined()
    expect(tZhCN(og!.labelId)).toBe('OG 图缓存')
    expect(tEnUS(og!.labelId)).toBe('OG image cache')
  })

  it('interpolates the live prefix into the description', () => {
    const og = CACHE_DECLARATIONS.find((entry) => entry.id === 'og')!
    expect(tZhCN(og.descriptionId, { prefix: 'og:' })).toBe(
      '/images/og/:slug.png 的渲染结果，键形如 og:<slug>-<hash>。修改 OG 尺寸或文章封面 / 摘要后清理。',
    )
    expect(tZhCN(og.descriptionId, { prefix: 'custom:' })).toContain('custom:<slug>-<hash>')
    expect(tEnUS(og.descriptionId, { prefix: 'og:' })).toContain('og:<slug>-<hash>')
    const feed = CACHE_DECLARATIONS.find((entry) => entry.id === 'feed')!
    expect(tZhCN(feed.descriptionId, { prefix: 'feed:xml:' })).toContain('feed:xml:cat:<slug>')
  })

  it('resolves the reserved bucket labels through the catalogs', () => {
    for (const bucket of RESERVED_CACHE_BUCKETS) {
      expect(tZhCN(bucket.labelId).length).toBeGreaterThan(0)
      expect(tEnUS(bucket.descriptionId).length).toBeGreaterThan(0)
    }
    const session = RESERVED_CACHE_BUCKETS.find((bucket) => bucket.id === 'session')!
    expect(tZhCN(session.labelId)).toBe('登录会话')
    expect(tEnUS(session.labelId)).toBe('Sign-in sessions')
  })
})
