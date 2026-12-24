import type { ListingPostCard, SidebarPostLink } from '@kobato/api/floor/catalog/model'
import type { ContentSettings, SidebarSettings } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { brandingVersionSuffix, getSidebarWidgetCount } from '@kobato/api/floor/settings/presentation'
import { shuffle } from '@kobato/api/floor/utils/sampling'
import {
  listLiveVisiblePostIds,
  listLiveVisiblePostMetasWithCover,
  listPinnedLiveVisiblePostMetas,
  listPostMetasByIds,
  listVisibleLivePostIdsOrderedById,
} from '@kobato/db/sqlite/operations/content/post-feature'
import { entityPermalink } from '@kobato/server/domains/publishing/model'
import { listPostCards } from '@kobato/server/domains/publishing/projection'

const FEATURE_POST_COUNT = 3

export async function selectFeaturePosts(
  db: Database,
  seed: string,
  content: ContentSettings,
  openGraph?: Parameters<typeof brandingVersionSuffix>[0],
): Promise<ListingPostCard[]> {
  if (!content.post.featureEnabled) {
    return []
  }

  const now = new Date()

  const pinnedMetas = await listPinnedLiveVisiblePostMetas(db, FEATURE_POST_COUNT, now)

  if (pinnedMetas.length === FEATURE_POST_COUNT) {
    return listPostCards(db, pinnedMetas, openGraph)
  }

  const pageSize = content.pagination.posts
  const recentWindow = pageSize * 2

  const [recentIds, allWithCover] = await Promise.all([
    listLiveVisiblePostIds(db, recentWindow, now),
    listLiveVisiblePostMetasWithCover(db, 100, now),
  ])

  const recentIdSet = new Set(recentIds)
  const pinnedSlugs = new Set(pinnedMetas.map((m) => m.slug))
  const candidateMetas = allWithCover.filter((m) => !pinnedSlugs.has(m.slug) && !recentIdSet.has(m.id))
  const projected = await listPostCards(db, [...pinnedMetas, ...candidateMetas], openGraph)
  const pinned = projected.slice(0, pinnedMetas.length)
  const candidates = projected.slice(pinnedMetas.length)

  const withCover = candidates.filter((post) => post.cover)
  const pool = withCover.length >= FEATURE_POST_COUNT - pinned.length ? withCover : candidates

  let result: ListingPostCard[]
  if (pool.length + pinned.length < FEATURE_POST_COUNT) {
    const fallbackPool = candidates
    result = [...pinned, ...fallbackPool].slice(0, FEATURE_POST_COUNT)
  } else {
    const shuffled = shuffle(pool, `feature-posts:${seed}:${pool.length}`)
    result = [...pinned, ...shuffled.slice(0, FEATURE_POST_COUNT - pinned.length)]
  }

  return result
}

export interface SidebarSelection {
  settings: SidebarSettings
  seed: string
}

export async function selectSidebarPosts(db: Database, selection: SidebarSelection): Promise<SidebarPostLink[]> {
  const count = getSidebarWidgetCount(selection.settings, 'recentPosts')
  if (count <= 0) {
    return []
  }
  const candidateIds = await listVisibleLivePostIdsOrderedById(db)
  if (candidateIds.length === 0) {
    return []
  }
  const picked = shuffle(candidateIds, `${selection.seed}|posts|${candidateIds.length}`).slice(0, count)
  const metas = await listPostMetasByIds(db, picked)
  const metaById = new Map(metas.map((meta) => [meta.id, meta]))
  const ordered = picked.flatMap((id) => {
    const meta = metaById.get(id)
    return meta === undefined ? [] : [meta]
  })
  return ordered.map((meta) => ({ slug: meta.slug, title: meta.title, permalink: entityPermalink('post', meta.slug) }))
}
