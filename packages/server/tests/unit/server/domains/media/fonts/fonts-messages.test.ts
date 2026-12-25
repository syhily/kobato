import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const PARAM_CASES: MessageKeyCase[] = [
  {
    key: 'fonts.error.inUse',
    params: { slots: 'body, serif' },
  },
  {
    key: 'fonts.error.tableTruncated',
    params: { index: 2, total: 5 },
  },
  {
    key: 'fonts.error.tableOutOfBounds',
    params: { tag: 'name', offset: 10, length: 20, size: 25 },
  },
  {
    key: 'fonts.error.tooLarge',
    params: { max: 1024 },
  },
  {
    key: 'fonts.error.packageTooLarge',
    params: { max: '10 MB' },
  },
]

const PLAIN_KEYS: UiMessageId[] = [
  'fonts.error.notFound',
  'fonts.error.wrongFormat',
  'fonts.error.unreadable',
  'fonts.error.unknownSlot',
  'fonts.error.packageMissing',
  'fonts.error.nameRequired',
  'fonts.error.tableDirectory',
]

registerMessageLocaleSuite('fonts messages', PARAM_CASES, PLAIN_KEYS)
