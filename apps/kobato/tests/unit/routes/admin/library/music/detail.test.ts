import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { rootMatchesWithI18n } from '@kobato/api/tests/utils/i18n'
import { describe, expect, it } from 'vitest'

import { meta } from '@/routes/admin/library/music/detail'

describe('route: admin/library/music/detail', () => {
  describe('meta', () => {
    it('returns meta tags with the page title', () => {
      const result = meta(unsafeCast<Parameters<typeof meta>[0]>({ matches: rootMatchesWithI18n() }))
      expect(Array.isArray(result)).toBe(true)
      expect(result).toContainEqual({ title: '歌曲详情 - 且听书吟' })
    })
  })
})
