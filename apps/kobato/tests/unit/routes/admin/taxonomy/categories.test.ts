import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { rootMatchesWithI18n } from '@kobato/api/tests/utils/i18n'
import { describe, expect, it } from 'vitest'

import { meta } from '@/routes/admin/taxonomy/categories'

describe('route: admin/taxonomy/categories', () => {
  describe('meta', () => {
    it('returns meta tags with the page title', () => {
      const result = meta(unsafeCast<Parameters<typeof meta>[0]>({ matches: rootMatchesWithI18n() }))
      expect(Array.isArray(result)).toBe(true)
      expect(result).toContainEqual({ title: '分类管理 - 且听书吟' })
    })
  })
})
