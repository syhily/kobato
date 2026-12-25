import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'newsletter.error.confirmFailed',
  },
  {
    key: 'newsletter.error.confirmMailFailed',
  },
  {
    key: 'newsletter.error.disabled',
  },
  {
    key: 'newsletter.error.invalidConfirm',
  },
  {
    key: 'newsletter.error.invalidId',
  },
  {
    key: 'newsletter.error.invalidUnsubscribe',
  },
  {
    key: 'newsletter.error.rateLimited',
  },
]

registerMessageLocaleSuite('newsletter messages', CASES)
