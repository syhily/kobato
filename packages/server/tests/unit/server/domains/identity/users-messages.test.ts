import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'account.error.passwordWrong',
  },
  {
    key: 'users.error.cannotChangeOwnRole',
  },
  {
    key: 'users.error.cannotDeleteSelf',
  },
  {
    key: 'users.error.cannotDeleteSoleAdmin',
  },
  {
    key: 'users.error.cannotDemoteSoleAdmin',
  },
  {
    key: 'users.error.createAuthorFailed',
  },
  {
    key: 'users.error.deleteNotFound',
  },
  {
    key: 'users.error.emailTaken',
  },
  {
    key: 'users.error.inviteTooFrequent',
  },
  {
    key: 'users.error.mailFailedCleanupFailed',
  },
  {
    key: 'users.error.mailFailedRolledBack',
  },
  {
    key: 'users.error.muteTargetNotFound',
  },
  {
    key: 'users.error.notFound',
  },
  {
    key: 'users.error.resetMailTooFrequent',
  },
]

registerMessageLocaleSuite('users messages', CASES)
