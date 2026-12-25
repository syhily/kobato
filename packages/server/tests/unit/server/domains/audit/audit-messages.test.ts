import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'audit.error.exportTooLarge',
    params: { max: 10000 },
  },
  {
    key: 'audit.error.invalidActorId',
  },
]

registerMessageLocaleSuite('audit messages', CASES)
