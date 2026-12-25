import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

const EXPECTED_HASHES: Record<string, string> = {
  enUS: 'e99a91b91a4e048c33c9e8d421d7339c46906a9d69c56df8a669f46c4f722901',
  zhCN: 'f310f6087c9f5b7a9767bc78ba2b549c423da86402ffa477c02947edad8ba31e',
  zhHK: '391f7528628ba5c382f5f0bcfd9583a3777ca339cc939aaff7f595ef27f2d423',
  zhTW: '76225bc2f945b47f72a0bd45b0ad8596048fc5fda288f98cc87f1d0b41808149',
}

function canonicalHash(catalog: Record<string, string>): string {
  const sorted: Record<string, string> = {}
  for (const key of Object.keys(catalog).sort()) {
    sorted[key] = catalog[key] ?? ''
  }
  return createHash('sha256').update(JSON.stringify(sorted)).digest('hex')
}

describe('i18n domain-module split keeps all 3012 message strings byte-identical', () => {
  it('matches the pre-split SHA-256 hashes for all four locales via uiMessagesFor', () => {
    const catalogs: Record<string, Record<string, string>> = {
      enUS: uiMessagesFor('en-US'),
      zhCN: uiMessagesFor('zh-CN'),
      zhHK: uiMessagesFor('zh-HK'),
      zhTW: uiMessagesFor('zh-TW'),
    }
    for (const [key, hash] of Object.entries(EXPECTED_HASHES)) {
      expect(canonicalHash(catalogs[key] ?? {}), key).toBe(hash)
      expect(Object.keys(catalogs[key] ?? {})).toHaveLength(3012)
    }
  })
})
