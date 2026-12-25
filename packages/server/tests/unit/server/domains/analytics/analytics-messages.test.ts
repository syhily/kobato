import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'analytics.error.geoipDownloadConnect',
  },
  {
    key: 'analytics.error.geoipDownloadStatus',
    params: { status: 404 },
  },
  {
    key: 'analytics.error.geoipDownloadTimeout',
  },
  {
    key: 'analytics.error.geoipInvalid',
  },
  {
    key: 'analytics.error.geoipTooLarge',
    params: { max: '100 MB' },
  },
  {
    key: 'analytics.error.geoipVersionConnect',
  },
  {
    key: 'analytics.error.geoipVersionInvalid',
  },
  {
    key: 'analytics.error.geoipVersionStatus',
    params: { status: 502 },
  },
  {
    key: 'analytics.error.geoipVersionTimeout',
  },
]

registerMessageLocaleSuite('analytics messages', CASES)
