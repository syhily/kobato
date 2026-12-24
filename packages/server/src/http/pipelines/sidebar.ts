import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { isSidebarWidgetEnabled } from '@kobato/api/floor/settings/presentation'

import type { BlogSession } from '../../domains/auth/session-storage'

import { userSession } from '../../domains/auth/primitives'
import { latestComments } from '../../domains/comments/services/public-query'
import { requireSettingsSection } from '../../floor/settings/snapshot'

export async function loadSidebarData(db: Database, session: BlogSession, settings: BlogSettingsBundle | null) {
  const admin = userSession(session)?.role === 'admin'
  const sidebar = requireSettingsSection('sidebar', settings)
  const recentComments = isSidebarWidgetEnabled(sidebar, 'recentComments') ? await latestComments(db, settings) : []

  return { admin, recentComments }
}
