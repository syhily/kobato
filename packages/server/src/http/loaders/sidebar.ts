import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession } from '@kobato/server/domains/auth/session-storage'

import { isSidebarWidgetEnabled } from '@kobato/api/floor/settings/presentation'
import { requireBlogSettingsSection } from '@kobato/base/settings/getters'
import { userSession } from '@kobato/server/domains/auth/primitives'
import { latestComments } from '@kobato/server/domains/comments/services/public-query'

export async function loadSidebarData(db: Database, session: BlogSession, settings: BlogSettingsBundle | null) {
  const admin = userSession(session)?.role === 'admin'
  const sidebar = requireBlogSettingsSection('sidebar', settings)
  const recentComments = isSidebarWidgetEnabled(sidebar, 'recentComments') ? await latestComments(db, settings) : []

  return { admin, recentComments }
}
