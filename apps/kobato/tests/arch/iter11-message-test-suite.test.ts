import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const CONSOLIDATED_MESSAGE_TESTS = [
  'packages/server/tests/unit/server/domains/analytics/analytics-messages.test.ts',
  'packages/server/tests/unit/server/domains/audit/audit-messages.test.ts',
  'packages/server/tests/unit/server/domains/backup/backup-messages.test.ts',
  'packages/server/tests/unit/server/domains/engagement/comments/comments-messages.test.ts',
  'packages/server/tests/unit/server/domains/friends/friends-messages.test.ts',
  'packages/server/tests/unit/server/domains/identity/users-messages.test.ts',
  'packages/server/tests/unit/server/domains/newsletter/newsletter-messages.test.ts',
  'packages/server/tests/unit/server/domains/notifications/notifications-messages.test.ts',
  'packages/server/tests/unit/server/domains/settings/sections/sections-messages.test.ts',
  'packages/server/tests/unit/server/domains/update/update-messages.test.ts',
  'packages/server/tests/unit/server/http/controllers/account/likes-messages.test.ts',
  'packages/server/tests/unit/server/http/pipelines/search-messages.test.ts',
  'packages/server/tests/unit/server/domains/media/branding/assets-messages.test.ts',
  'packages/server/tests/unit/server/domains/media/fonts/fonts-messages.test.ts',
  'packages/server/tests/unit/server/domains/media/images/images-messages.test.ts',
  'packages/server/tests/unit/server/domains/media/storage/storage-messages.test.ts',
  'packages/server/tests/unit/server/domains/music/music-messages.test.ts',
] as const

describe('message locale tests stay free of duplicated four-locale string dictionaries (iteration #11)', () => {
  it('consolidated message test files delegate to the shared suite and carry no copied four-locale dictionaries', () => {
    expect(existsSync('packages/server/tests/utils/locale-message-suite.ts')).toBe(true)
    for (const file of CONSOLIDATED_MESSAGE_TESTS) {
      const source = readFileSync(file, 'utf8')
      expect(source, file).toContain('registerMessageLocaleSuite(')
      expect(source, file).not.toContain("'zh-TW':")
      expect(source, file).not.toContain("'zh-HK':")
      expect(source, file).toContain('key:')
    }
  })

  it('positive probes: copied dictionary detector flags copied locale dictionaries and ignores case declarations', () => {
    const isCopiedDict = (src: string): boolean => src.includes("'zh-TW':") || src.includes("'zh-HK':")
    expect(isCopiedDict("'en-US': 'A', 'zh-CN': '甲', 'zh-TW': '甲'")).toBe(true)
    expect(isCopiedDict("const CASES = [{ key: 'audit.error.invalidActorId' }]")).toBe(false)
  })
})
