import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'public.search.resultTitle',
    params: { query: 'react' },
  },
]

registerMessageLocaleSuite('search messages', CASES)
