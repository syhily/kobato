import { rootMatchesWithI18n } from '@kobato/api/tests/utils/i18n'
import { routeArgsOf } from '@tests/utils/route-meta'
import { describe, expect, it } from 'vitest'

import { meta } from '@/routes/category/list'

describe('route: public/category/list', () => {
  describe('meta', () => {
    it('falls back to base meta when loaderData has no seo', () => {
      const result = meta(routeArgsOf(meta, { loaderData: { title: 'general' }, matches: rootMatchesWithI18n() }))
      expect(Array.isArray(result)).toBe(true)
      expect(result).toContainEqual({ title: '且听书吟 - 诗与梦想的远方' })
    })

    it('uses loader seo when provided', () => {
      const result = meta(
        routeArgsOf(meta, { loaderData: { seo: [{ name: 'x', content: 'y' }] }, matches: rootMatchesWithI18n() }),
      )
      expect(result).toEqual([{ name: 'x', content: 'y' }])
    })
  })
})
