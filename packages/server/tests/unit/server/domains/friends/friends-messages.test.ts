import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'friends.error.alreadyApplied',
  },
  {
    key: 'friends.error.duplicateHomepage',
  },
  {
    key: 'friends.error.homepageSubmitted',
  },
  {
    key: 'friends.error.homepageTaken',
  },
  {
    key: 'friends.error.notFound',
  },
]

registerMessageLocaleSuite('friends messages', CASES)
