import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import { requireBlogSettingsSection } from '@kobato/api/floor/settings/getters'
import { tryParseUrl } from '@kobato/api/floor/utils/safe-url'
import { upsertWebmentionOutbox } from '@kobato/db/sqlite/operations/engagement/webmention-outbox'
import { normalizeForMatch } from '@kobato/server/domains/engagement/webmentions/verify'
import { entityCommentUrl } from '@kobato/server/domains/publishing/model'
import { wirePostPublishHook } from '@kobato/server/domains/publishing/service'
import { rescheduleJobByName } from '@kobato/server/infra/job-registry'

export const MAX_OUTBOUND_LINKS_PER_POST = 50

export function extractExternalLinks(body: LexicalEditorState, siteHost: string): string[] {
  const seen = new Set<string>()
  visitLexicalNodes(body, (node) => {
    if (node.type !== 'link' && node.type !== 'autolink') {
      return
    }
    if (seen.size >= MAX_OUTBOUND_LINKS_PER_POST) {
      return
    }
    if (typeof node.url !== 'string') {
      return
    }
    const url = node.url
    const normalized = normalizeForMatch(url)
    if (normalized === null) {
      return
    }
    const host = tryParseUrl(normalized)?.host
    if (host === undefined || host === siteHost) {
      return
    }
    seen.add(normalized)
  })
  return [...seen]
}

export async function enqueuePostWebmentionOutbox(
  db: Database,
  slug: string,
  body: LexicalEditorState,
  publishedAt: Date | null | undefined,
  settings: BlogSettingsBundle | null,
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
  rescheduleJobByName('webmentions.outbox')
  return links.length
}

export function wireWebmentionPostPublishHook(): void {
  wirePostPublishHook(async (db, meta, body, _warnings, settings) => {
    await enqueuePostWebmentionOutbox(db, meta.slug, body, meta.publishedAt, settings)
  })
}
