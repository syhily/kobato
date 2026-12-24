import type { MetingSource } from '@kobato/api/contracts/admin/music'
import type { MusicProvider } from '@kobato/server/domains/music/providers/types'

import { neteaseProvider } from '@kobato/server/domains/music/providers/netease'
import { tencentProvider } from '@kobato/server/domains/music/providers/tencent'

const providers: Record<MetingSource, MusicProvider> = {
  netease: neteaseProvider,
  tencent: tencentProvider,
}

export function getProvider(source: MetingSource): MusicProvider {
  return providers[source]
}

export function __setProviderForTests(source: MetingSource, provider: MusicProvider | null): void {
  providers[source] = provider ?? (source === 'netease' ? neteaseProvider : tencentProvider)
}
