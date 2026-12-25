import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'backup.error.passwordWrong',
  },
  {
    key: 'backup.error.fileTooLarge',
  },
  {
    key: 'backup.error.restoreRunning',
  },
  {
    key: 'backup.error.configRejected',
    params: { message: 'sessionSecret too short' },
  },
  {
    key: 'backup.error.uploadExpired',
  },
  {
    key: 'backup.error.weeklyDayRequired',
  },
  {
    key: 'backup.error.monthlyDayRequired',
  },
]

registerMessageLocaleSuite('backup messages', CASES)
