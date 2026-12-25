import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const PARAM_CASES: MessageKeyCase[] = [
  {
    key: 'assets.error.slotFormat',
    params: { slot: 'logo', type: 'SVG' },
  },
  {
    key: 'assets.error.slotTooLarge',
    params: { slot: 'icon192', max: 1024 },
  },
]

const PLAIN_KEYS: UiMessageId[] = [
  'assets.error.settingsNotInstalled',
  'assets.error.invalidSvg',
  'assets.error.svgScript',
  'common.error.uploadEmpty',
  'common.error.uploadTooLarge',
  'common.error.uploadMissing',
]

registerMessageLocaleSuite('assets messages', PARAM_CASES, PLAIN_KEYS)
