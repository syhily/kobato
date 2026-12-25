import type { LexicalNodeJson } from '@kobato/api/floor/lexical/node-catalog'
import type { LexicalEditorState } from '@kobato/api/floor/lexical/schema'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'

import { STORAGE_ROUTE_PREFIX } from '@kobato/api/floor/assets/asset-url'
import { SOLUTION_NODE_TYPE, TWO_COLUMN_NODE_TYPE } from '@kobato/api/floor/lexical/node-whitelist'
import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { visitLexicalNodes } from '@kobato/api/floor/lexical/walk'
import {
  listContentBodies,
  listNonEmptyCoverRows,
  updateContentBody,
  updateEntityCover,
  type CoverOwnerEntity,
} from '@kobato/db/sqlite/operations/content/entity-asset'
import { findSettingByScope, upsertSetting } from '@kobato/db/sqlite/operations/system/setting'
import { resolveSrcToStoragePath } from '@kobato/server/domains/media/query'
import { hydrateBlogSettings } from '@kobato/server/domains/settings/service'
import { computeBodyProjections } from '@kobato/server/infra/lexical/lexical-projection'
import { getLogger } from '@kobato/server/infra/logger'
import { parseAssetUrl, publicBaseUrl } from '@kobato/server/infra/storage/public-url'

const log = getLogger('content.asset-url-backfill')

const BOOT_FLAG_SCOPE = 'system.asset-url-backfill'

interface AssetUrlBackfillResult {
  contentRows: number
  posts: number
  pages: number
  friends: number
  categories: number
  skippedContentRows: number
}

function rewritableStoragePath(src: string, publicBaseUrl: string | null): string | null {
  if (publicBaseUrl !== null && src.startsWith(`${publicBaseUrl}/`)) {
    return nonEmpty(resolveSrcToStoragePath(src, publicBaseUrl))
  }
  if (src.startsWith('/images/') || src.startsWith('images/')) {
    return null
  }
  if (src.startsWith('http://') || src.startsWith('https://')) {
    try {
      if (new URL(src).pathname.startsWith('/images/')) {
        return null
      }
    } catch {
      return null
    }
  }
  if (src.startsWith('storage/')) {
    return nonEmpty(resolveSrcToStoragePath(src, null))
  }
  const parsed = parseAssetUrl(src, { anyOrigin: true })
  if (parsed === null || parsed.route !== STORAGE_ROUTE_PREFIX) {
    return null
  }
  return nonEmpty(parsed.key)
}

function nonEmpty(path: string | null): string | null {
  return path === null || path === '' ? null : path
}

function siteOwnedSrc(storagePath: string): string {
  return `/storage/${storagePath.startsWith('/') ? storagePath.slice(1) : storagePath}`
}

type NestedHtmlField = 'left' | 'right' | 'content'

function nestedHtmlEntries(node: LexicalNodeJson): Array<[NestedHtmlField, string]> {
  if (node.type === SOLUTION_NODE_TYPE || node.type === 'footnotedefinition') {
    return [['content', node.content]]
  }
  if (node.type === TWO_COLUMN_NODE_TYPE) {
    return [
      ['left', node.left],
      ['right', node.right],
    ]
  }
  return []
}

const HTML_ATTR_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
}

function unescapeHtmlAttribute(value: string): string {
  return value.replace(/&([a-zA-Z#0-9]+);/g, (match, entity: string) => HTML_ATTR_ENTITIES[entity] ?? match)
}

function escapeHtmlAttribute(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function rewriteHtmlImgSrcs(html: string, rewrite: (src: string) => string | null): { html: string; changed: boolean } {
  let changed = false
  const next = html.replace(
    /(<img\b[^>]*?\bsrc=")([^"]*)(")/gi,
    (match, prefix: string, rawSrc: string, suffix: string) => {
      const rewritten = rewrite(unescapeHtmlAttribute(rawSrc))
      if (rewritten === null) {
        return match
      }
      changed = true
      return `${prefix}${escapeHtmlAttribute(rewritten)}${suffix}`
    },
  )
  return { html: next, changed }
}

export function rewriteLexicalBodyAssetUrls(
  state: LexicalEditorState,
  publicBaseUrl: string | null,
): { state: LexicalEditorState; changed: boolean } {
  let changed = false
  visitLexicalNodes(state, (node) => {
    if (node.type === 'image') {
      const storagePath =
        node.storagePath !== undefined && node.storagePath !== ''
          ? node.storagePath
          : rewritableStoragePath(node.src, publicBaseUrl)
      if (storagePath === null) {
        return
      }
      const next = siteOwnedSrc(storagePath)
      if (node.src !== next) {
        node.src = next
        changed = true
      }
      return
    }
    for (const [field, html] of nestedHtmlEntries(node)) {
      if (html === '') {
        continue
      }
      const rewritten = rewriteHtmlImgSrcs(html, (src) => rewriteAssetReference(src, publicBaseUrl))
      if (rewritten.changed) {
        if (field === 'content' && 'content' in node) {
          node.content = rewritten.html
        } else if (field === 'left' && 'left' in node) {
          node.left = rewritten.html
        } else if (field === 'right' && 'right' in node) {
          node.right = rewritten.html
        }
        changed = true
      }
    }
  })
  return { state, changed }
}

async function persistRewrittenLexicalRow(
  db: Database,
  id: number,
  state: LexicalEditorState,
  settings: BlogSettingsBundle | null,
): Promise<void> {
  let projections: { bodyHtml: string; bodyText: string; bodyHtmlFeed: string } | null = null
  try {
    projections = settings === null ? null : await computeBodyProjections(state, settings)
  } catch (error) {
    log.warn('Projection re-derivation failed; writing the rewritten body only', { id, error: String(error) })
  }
  await updateContentBody(db, id, { body: state, projections })
}

export function rewriteAssetReference(url: string, publicBaseUrl: string | null): string | null {
  if (url === '') {
    return null
  }
  const storagePath = rewritableStoragePath(url, publicBaseUrl)
  if (storagePath === null) {
    return null
  }
  const next = siteOwnedSrc(storagePath)
  return url === next ? null : next
}

export async function backfillStorageAssetUrls(
  db: Database,
  settings: BlogSettingsBundle | null,
): Promise<AssetUrlBackfillResult> {
  const baseUrl = publicBaseUrl(settings)
  const result: AssetUrlBackfillResult = {
    contentRows: 0,
    posts: 0,
    pages: 0,
    friends: 0,
    categories: 0,
    skippedContentRows: 0,
  }

  const contentRows = await listContentBodies(db)
  for (const row of contentRows) {
    try {
      const parsedBody = lexicalEditorStateSchema.safeParse(row.body)
      if (parsedBody.success) {
        const { state, changed } = rewriteLexicalBodyAssetUrls(parsedBody.data, baseUrl)
        if (changed) {
          await persistRewrittenLexicalRow(db, row.id, state, settings)
          result.contentRows += 1
        }
        continue
      }
      result.skippedContentRows += 1
      log.warn('Skipping content row with unrecognized body shape', { id: row.id })
    } catch (error) {
      result.skippedContentRows += 1
      log.warn('Skipping content row with unrewritable body', { id: row.id, error: String(error) })
    }
  }

  result.posts = await rewriteCoversFor(db, 'post', baseUrl)
  result.pages = await rewriteCoversFor(db, 'page', baseUrl)
  result.friends = await rewriteCoversFor(db, 'friend', baseUrl)
  result.categories = await rewriteCoversFor(db, 'category', baseUrl)
  return result
}

async function rewriteUrlRows(
  db: Database,
  entity: CoverOwnerEntity,
  rows: { id: number; url: string }[],
  baseUrl: string | null,
): Promise<number> {
  let count = 0
  for (const row of rows) {
    const next = rewriteAssetReference(row.url, baseUrl)
    if (next !== null) {
      await updateEntityCover(db, entity, row.id, next)
      count += 1
    }
  }
  return count
}

async function rewriteCoversFor(db: Database, entity: CoverOwnerEntity, baseUrl: string | null): Promise<number> {
  return rewriteUrlRows(db, entity, await listNonEmptyCoverRows(db, entity), baseUrl)
}

export async function runAssetUrlBackfillOnceAtBoot(db: Database): Promise<void> {
  try {
    if (findSettingByScope(db, BOOT_FLAG_SCOPE) !== null) {
      return
    }
    const result = await backfillStorageAssetUrls(db, await hydrateBlogSettings(db))
    if (result.skippedContentRows > 0) {
      log.warn('Storage asset URL backfill skipped rows; flag withheld, retrying next boot', { ...result })
      return
    }
    upsertSetting(db, { completedAt: new Date().toISOString(), ...result }, null, BOOT_FLAG_SCOPE)
    log.info('Storage asset URL backfill completed', { ...result })
  } catch (error) {
    log.warn('Storage asset URL backfill failed; will retry on next boot', { error: String(error) })
  }
}
