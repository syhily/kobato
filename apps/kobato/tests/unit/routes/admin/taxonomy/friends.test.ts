import { rootMatchesWithI18n } from '@kobato/api/tests/utils/i18n'
import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { describe, expect, it } from 'vitest'

import { meta } from '@/routes/admin/taxonomy/friends'

describe('route: admin/taxonomy/friends', () => {
  describe('meta', () => {
    it('returns meta tags with the page title', () => {
      const result = meta(testFixture<Parameters<typeof meta>[0]>({ matches: rootMatchesWithI18n() }))
      expect(Array.isArray(result)).toBe(true)
      expect(result).toContainEqual({ title: '友链管理 - 且听书吟' })
    })
  })
})
