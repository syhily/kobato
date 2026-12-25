import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const PARAM_CASES: MessageKeyCase[] = [
  {
    key: 'music.error.assetBadProtocol',
    params: { asset: 'audio' },
  },
  {
    key: 'music.error.assetBlockedHost',
    params: { asset: 'cover' },
  },
  {
    key: 'music.error.downloadFailed',
    params: { asset: 'audio' },
  },
  {
    key: 'music.error.downloadFailedStatus',
    params: { asset: 'cover', status: 503 },
  },
  {
    key: 'music.error.upstreamTrackNotFound',
    params: { sourceId: 'abc123' },
  },
]

const PLAIN_KEYS: UiMessageId[] = [
  'music.error.notFound',
  'music.error.notFoundOrDeleted',
  'music.error.notFoundOrOffline',
  'music.error.metadataWriteFailed',
  'music.error.playerIdConflict',
  'music.error.upstreamUnavailable',
  'music.error.upstreamNoAudio',
  'music.error.upstreamIncomplete',
  'music.error.upstreamNoVkey',
]

registerMessageLocaleSuite('music messages', PARAM_CASES, PLAIN_KEYS)
