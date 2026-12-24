import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession, SessionUser } from '@kobato/server/domains/auth/session-storage'
import type { AppLocalization } from '@kobato/server/floor/settings/app-localization'
import type { RequestFacts } from '@kobato/server/infra/http/request-facts'

export interface HandlerContext {
  request: Request
  responseHeaders: Headers
  session: BlogSession
  viewer: SessionUser | null
  clientAddress: string
  url: URL
  requestFacts: RequestFacts
  db: Database
  cspNonce: string
  readonly settings: BlogSettingsBundle | null
  readonly localization: AppLocalization
  markSessionDirty: () => void
}

export type AuthedHandlerContext = Omit<HandlerContext, 'viewer'> & {
  viewer: SessionUser
}
