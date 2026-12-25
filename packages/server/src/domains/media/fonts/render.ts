import type { ResolvedFont, ResolvedFonts } from '@kobato/api/floor/assets/fonts'
import type { BlogSettingsBundle, FontsSettings } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { findFontRowsByIds } from '@kobato/db/sqlite/operations/system/font'
import { resolveSlotOrder } from '@kobato/server/domains/media/fonts/read'
import { getLogger } from '@kobato/server/infra/logger'
import { resolveAssetUrl } from '@kobato/server/infra/storage/public-url'

const log = getLogger('fonts.render')

const EMPTY: ResolvedFonts = { global: [], post: [], code: [] }

function etagToTimestamp(etag: string): number {
  return parseInt(etag.slice(0, 8), 16)
}

export async function resolveFontsForRender(
  db: Database,
  settings: FontsSettings,
  wantsPostFonts: boolean,
  bundle: BlogSettingsBundle | null = null,
): Promise<ResolvedFonts> {
  const globalIds = settings.global
  const postIds = wantsPostFonts ? settings.post : []
  const codeIds = wantsPostFonts ? settings.code : []
  const allIds = [...globalIds, ...postIds, ...codeIds]
  if (allIds.length === 0) {
    return EMPTY
  }

  const byId = await findFontRowsByIds(db, allIds)
  if (byId.size === 0) {
    return EMPTY
  }

  const toResolved = (ids: readonly string[]): ResolvedFont[] =>
    resolveSlotOrder(ids, byId).map((row) => {
      let href: string
      try {
        href = resolveAssetUrl(bundle, row.cssKey, etagToTimestamp(row.etag), {
          route: '/fonts/embedded/',
          stripPrefix: 'fonts/',
        })
      } catch (error) {
        log.warn('Failed to resolve font URL', { id: row.id, error: String(error) })
        href = ''
      }
      return { family: row.familyName, href }
    })

  return {
    global: toResolved(globalIds),
    post: toResolved(postIds),
    code: toResolved(codeIds),
  }
}
