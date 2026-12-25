import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession, SessionUser } from '@kobato/server/domains/identity/types'
import type { AppLocalization } from '@kobato/server/floor/settings/app-localization'
import type { RequestFacts } from '@kobato/server/infra/http/request-facts'
import type { AppRuntime } from '@kobato/server/infra/runtime'

import { RateLimiterRegistry } from '@kobato/server/infra/rate-limit'
import { StorageRegistry } from '@kobato/server/infra/storage/registry'

export interface HandlerContext {
  request: Request
  responseHeaders: Headers
  session: BlogSession
  viewer: SessionUser | null
  clientAddress: string
  url: URL
  requestFacts: RequestFacts
  runtime: AppRuntime
  db: Database
  rateLimits: RateLimiterRegistry
  mail: AppRuntime['mail']
  storage: StorageRegistry
  cspNonce: string
  readonly settings: BlogSettingsBundle | null
  readonly localization: AppLocalization
}

export type AuthedHandlerContext = Omit<HandlerContext, 'viewer'> & {
  viewer: SessionUser
}
