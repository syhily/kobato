import type { EntityTarget } from '@kobato/db/sqlite/target'

import type { UaClientHints } from './ua-parse'

export interface RawAccessEvent {
  eventId: string
  ts: Date
  ip: string
  ua: string
  clientHints?: UaClientHints | null
  path: string
  referer: string | null
  acceptLanguage: string | null
  target: EntityTarget | null
}
