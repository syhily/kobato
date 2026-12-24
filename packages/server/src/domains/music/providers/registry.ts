import type { MetingSource } from '@kobato/api/contracts/admin/music'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'

import type { MusicProvider } from './types'

import { neteaseProvider } from './netease'
import { tencentProvider } from './tencent'

const providers = new Map<MetingSource, MusicProvider>([
  ['netease', neteaseProvider],
  ['tencent', tencentProvider],
])

export function getProvider(source: string): MusicProvider {
  const provider = providers.get(unsafeCast<MetingSource>(source))
  if (!provider) {
    throw new Error(`Unknown music provider: ${source}`)
  }
  return provider
}

export function __setProviderForTests(source: MetingSource, provider: MusicProvider | null): void {
  providers.set(source, provider ?? (source === 'netease' ? neteaseProvider : tencentProvider))
}
