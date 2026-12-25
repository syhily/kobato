import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { JobScheduler } from '@kobato/server/infra/job-scheduler'

import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { tryParseUrl } from '@kobato/api/floor/utils/safe-url'
import { upsertWebmentionOutbox } from '@kobato/db/sqlite/operations/engagement/webmention-outbox'
import { extractExternalLinks } from '@kobato/server/domains/engagement/webmentions/enqueue'
import { entityCommentUrl } from '@kobato/server/domains/publishing/model'

export async function enqueuePostWebmentionOutbox(
  db: Database,
  slug: string,
  body: LexicalEditorState,
  publishedAt: Date | null | undefined,
  settings: BlogSettingsBundle | null,
  scheduler?: Pick<JobScheduler, 'reschedule'>,
): Promise<number> {
  const siteHost = tryParseUrl(requireBlogSettingsSection('siteIdentity', settings).website)?.host
  if (siteHost === undefined) {
    return 0
  }
  const links = extractExternalLinks(body, siteHost)
  if (links.length === 0) {
    return 0
  }
  const sourceUrl = entityCommentUrl(requireBlogSettingsSection('siteIdentity', settings).website, 'post', slug)
  const now = new Date()
  const delayUntil = publishedAt !== null && publishedAt !== undefined && publishedAt > now ? publishedAt : null
  for (const targetUrl of links) {
    await upsertWebmentionOutbox(db, { sourceUrl, targetUrl, nextRetryAt: delayUntil })
  }
  scheduler?.reschedule('webmentions.outbox')
  return links.length
}
