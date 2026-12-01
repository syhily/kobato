import { rootMatchesWithI18n } from '@kobato/api/tests/utils/i18n'
import { routeArgsOf } from '@tests/utils/route-meta'
import { describe, expect, it } from 'vitest'

import { meta } from '@/routes/page/detail'

describe('route: public/page/detail', () => {
  describe('meta', () => {
    it('falls back to base meta when loaderData is missing', () => {
      const result = meta(routeArgsOf(meta, { loaderData: undefined, matches: rootMatchesWithI18n() }))
      expect(Array.isArray(result)).toBe(true)
      expect(result).toContainEqual({ title: '且听书吟 - 诗与梦想的远方' })
    })

    it('emits page seo meta when loaderData is present', () => {
      const page = {
        title: 'About',
        slug: 'about',
        summary: 'About page',
        permalink: '/about',
        date: '2024-01-01T00:00:00.000Z',
      }
      const result = meta(routeArgsOf(meta, { loaderData: { page }, matches: rootMatchesWithI18n() }))
      expect(Array.isArray(result)).toBe(true)
      expect(result).toContainEqual({ title: 'About - 且听书吟' })
    })
  })
})
