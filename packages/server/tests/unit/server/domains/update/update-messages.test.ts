import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'update.error.alreadyLatest',
  },
  {
    key: 'update.error.archiveHashMismatch',
  },
  {
    key: 'update.error.contentsHashMismatch',
  },
  {
    key: 'update.error.releaseInvalid',
  },
  {
    key: 'update.error.targetMismatch',
    params: { target: 'linux-arm64', current: 'linux-x64' },
  },
  {
    key: 'update.error.nodeTooOld',
    params: { required: '99.0.0', current: '26.0.0' },
  },
  {
    key: 'update.error.feedFetchFailed',
  },
  {
    key: 'update.error.feedInvalid',
  },
  {
    key: 'update.error.downloadFailed',
    params: { status: 404 },
  },
  {
    key: 'update.error.extractFailed',
  },
  {
    key: 'update.error.jobRunning',
  },
  {
    key: 'update.error.packageTooLarge',
    params: { max: '512 MB' },
  },
  {
    key: 'update.error.sidecarDownloadFailed',
    params: { status: 502 },
  },
  {
    key: 'update.error.repositoryInvalid',
  },
  {
    key: 'update.error.releaseFetchFailed',
  },
  {
    key: 'update.error.releaseInvalidResponse',
  },
  {
    key: 'update.error.sidecarInvalid',
  },
]

registerMessageLocaleSuite('update messages', CASES)
