import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession } from '@kobato/server/domains/identity/types'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { isSidebarWidgetEnabled } from '@kobato/api/floor/settings/presentation'
import { latestComments } from '@kobato/server/domains/engagement/comments/public-query'

export async function loadSidebarData(db: Database, session: BlogSession, settings: BlogSettingsBundle | null) {
  const admin = session.get('user')?.role === 'admin'
  const sidebar = requireBlogSettingsSection('sidebar', settings)
  const recentComments = isSidebarWidgetEnabled(sidebar, 'recentComments') ? await latestComments(db, settings) : []

  return { admin, recentComments }
}
