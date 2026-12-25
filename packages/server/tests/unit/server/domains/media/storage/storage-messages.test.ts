import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const PARAM_CASES: MessageKeyCase[] = [
  {
    key: 'storage.error.snapshotMissing',
    params: { side: 'target' },
  },
  {
    key: 'storage.error.objectTooLarge',
    params: { size: 1024, max: 512 },
  },
  {
    key: 'storage.error.objectStreamTooLarge',
    params: { max: 512 },
  },
  {
    key: 'storage.error.localFileTooLarge',
    params: { size: 2048, max: 1024 },
  },
  {
    key: 'storage.error.copyFailed',
    params: { attempts: 3, key: 'images/a.png', message: 'timeout' },
  },
]

const PLAIN_KEYS: UiMessageId[] = [
  'storage.error.migrationRunning',
  'storage.error.migrationUnfinished',
  'storage.error.s3NotEnabled',
  'storage.error.targetSame',
  'storage.error.noActiveMigration',
  'storage.error.noResumableMigration',
  'storage.error.alreadyComplete',
  'storage.error.siteUrlMissing',
  'storage.error.disabled',
  'storage.error.credentialsMissing',
  'storage.error.unavailable',
  'storage.error.bucketMissing',
  'storage.error.credentialsInvalid',
  'storage.error.endpointUnreachable',
  'storage.error.connectivityFailed',
]

registerMessageLocaleSuite('storage messages', PARAM_CASES, PLAIN_KEYS)
