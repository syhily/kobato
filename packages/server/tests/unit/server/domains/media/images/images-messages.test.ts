import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const PARAM_CASES: MessageKeyCase[] = [
  {
    key: 'images.error.tooLarge',
    params: { max: '1.0 MB' },
  },
  {
    key: 'images.error.unsafeSegment',
    params: { segment: 'friendHost' },
  },
  {
    key: 'images.error.illegalSegmentValue',
    params: { segment: 'categorySlug', value: 'a/b' },
  },
  {
    key: 'images.error.worker.tooLarge',
    params: { megapixels: 50 },
  },
]

const PLAIN_KEYS: UiMessageId[] = [
  'images.error.notFound',
  'images.error.objectMissing',
  'images.error.storageFetchFailed',
  'images.error.unsupportedFormat',
  'images.error.metadataWriteFailed',
  'images.error.invalidHomepageUrl',
  'images.error.homepageUrlInvalid',
  'images.error.worker.unreadable',
  'images.error.worker.invalidDimensions',
  'images.error.worker.reencodeFailed',
]

registerMessageLocaleSuite('images messages', PARAM_CASES, PLAIN_KEYS)
