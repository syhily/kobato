import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'notifications.error.messageNotFound',
  },
  {
    key: 'notifications.error.noAdminRecipients',
  },
  {
    key: 'notifications.error.noAudience',
  },
  {
    key: 'notifications.error.noRecipients',
  },
  {
    key: 'notifications.error.noThreadRecipients',
  },
  {
    key: 'notifications.error.notReplyable',
  },
  {
    key: 'notifications.error.recallDirect',
  },
  {
    key: 'notifications.error.selfDirect',
  },
  {
    key: 'notifications.error.targetNotFound',
  },
]

registerMessageLocaleSuite('notifications messages', CASES)
