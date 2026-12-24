import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession } from '@kobato/server/domains/identity/types'

import { isSidebarWidgetEnabled } from '@kobato/api/floor/settings/presentation'
import { latestComments } from '@kobato/server/domains/engagement/comments/public-query'
import { userSession } from '@kobato/server/domains/identity/service'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'

export async function loadSidebarData(db: Database, session: BlogSession, settings: BlogSettingsBundle | null) {
  const admin = userSession(session)?.role === 'admin'
  const sidebar = requireSettingsSection('sidebar', settings)
  const recentComments = isSidebarWidgetEnabled(sidebar, 'recentComments') ? await latestComments(db, settings) : []

  return { admin, recentComments }
}
