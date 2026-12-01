import { rootMatchesWithI18n } from '@kobato/api/tests/utils/i18n'
import { routeArgsOf } from '@tests/utils/route-meta'
import { describe, expect, it } from 'vitest'

import { meta } from '@/routes/categories'

describe('route: public/categories', () => {
  describe('meta', () => {
    it('returns meta tags with the page title', () => {
      const result = meta(routeArgsOf(meta, { matches: rootMatchesWithI18n() }))
      expect(Array.isArray(result)).toBe(true)
      expect(result).toContainEqual({ title: '分类 - 且听书吟' })
    })
  })
})
