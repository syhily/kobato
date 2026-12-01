import { rootMatchesWithI18n } from '@kobato/api/tests/utils/i18n'
import { routeArgsOf } from '@tests/utils/route-meta'
import { describe, expect, it } from 'vitest'

import { meta } from '@/routes/archives'

describe('route: public/archives', () => {
  describe('meta', () => {
    it('returns an array containing the page title', () => {
      const result = meta(routeArgsOf(meta, { matches: rootMatchesWithI18n() }))
      expect(Array.isArray(result)).toBe(true)
      expect(result).toContainEqual({ title: '归档 - 且听书吟' })
    })
  })
})
