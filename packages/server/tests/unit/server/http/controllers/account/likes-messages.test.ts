import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'likes.error.rateLimited',
  },
  {
    key: 'likes.error.stale',
  },
]

registerMessageLocaleSuite('likes messages', CASES)
