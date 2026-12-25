import type { MessageKeyCase } from '@kobato/server/tests/utils/locale-message-suite'

import { registerMessageLocaleSuite } from '@kobato/server/tests/utils/locale-message-suite'

const CASES: MessageKeyCase[] = [
  {
    key: 'comments.error.notFound',
  },
  {
    key: 'comments.error.tooManyLinks',
    params: { max: 5 },
  },
  {
    key: 'comments.error.muted',
  },
  {
    key: 'comments.error.duplicate',
  },
  {
    key: 'comments.error.contentTooLong',
    params: { max: 10000 },
  },
  {
    key: 'webmentions.error.notFound',
  },
  {
    key: 'webmentions.error.rejected',
  },
]

registerMessageLocaleSuite('comments messages', CASES)
