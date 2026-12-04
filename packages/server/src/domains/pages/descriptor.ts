import type { AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { Page } from '@kobato/api/floor/catalog/model'
import type { NewPageMeta, ContentRow, PageMetaRow } from '@kobato/db/sqlite/types'
import type { MetaEntityDescriptor, UpsertMetaInputBase } from '@kobato/server/domains/content/entities/descriptor'
import type { OgWarmTarget } from '@kobato/server/domains/content/render-warmup'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import {
  findEntityMetaById,
  findEntityMetaBySlug,
  findPublicEntityMetaBySlug,
  insertEntityMeta,
  restoreEntityMeta,
  softDeleteEntityMeta,
  updateEntityMetaById,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import { makeContentEntityAdapter } from '@kobato/server/domains/content/entities/lifecycle-adapter'
import { makeEntityMutations } from '@kobato/server/domains/content/entities/mutate'
import { invalidateContent } from '@kobato/server/domains/content/invalidate'
import { readRevisionProjection, toAdminMetaDto } from '@kobato/server/domains/content/projection'
import { isLive } from '@kobato/server/domains/content/schemas/live-gate'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

interface PageMetaWriteInput extends UpsertMetaInputBase {
  showFriends?: boolean
}

function assertPageExists(meta: PageMetaRow | null): asserts meta is PageMetaRow {
  if (meta === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
  }
}

export function toCmsPage(
  meta: PageMetaRow,
  publishedRevision: ContentRow | null,
  options: {
    coverThumbhash?: string
    coverWidth?: number
    coverHeight?: number
  } = {},
): Page {
  const { bodyHtml, bodyHtmlFeed, bodyState, imageSources, headings } = readRevisionProjection(publishedRevision)

  return {
    id: String(meta.id),
    title: meta.title,
    date: meta.firstPublishedAt ?? meta.publishedAt,
    updated: meta.publishedAt,
    comments: meta.commentsEnabled,
    cover: meta.cover,
    coverThumbhash: options.coverThumbhash,
    coverWidth: options.coverWidth,
    coverHeight: options.coverHeight,
    og: meta.og ?? undefined,
    published: meta.published,
    summary: meta.summary,
    toc: meta.showToc,
    showUpdated: meta.showUpdated,
    contentLanguage: meta.contentLanguage,
    showFriends: meta.showFriends,
    slug: meta.slug,
    permalink: `/${meta.slug}`,
    headings,
    bodyHtml,
    bodyHtmlFeed,
    bodyState,
    imageSources,
    publishedRevisionId: meta.publishedRevisionId,
  }
}

export function toAdminPageDto(
  row: PageMetaRow & { authorName?: string | null },
  options: { commentCount?: number; commentPublicId?: string } = {},
): AdminPageDto {
  return {
    ...toAdminMetaDto(row, options),
    showFriends: row.showFriends,
  }
}

function pageOgTarget(meta: PageMetaRow): OgWarmTarget {
  return {
    slug: meta.slug,
    title: meta.title,
    summary: meta.summary || requireSettingsSection('siteIdentity').description,
    cover: meta.cover,
  }
}

export const pageDescriptor: MetaEntityDescriptor<
  PageMetaRow,
  NewPageMeta,
  PageMetaWriteInput,
  Record<string, never>,
  AdminPageDto,
  Page
> = {
  entityType: 'page',
  repos: {
    findMetaById: (db, id) => unsafeCast<PageMetaRow | null>(findEntityMetaById(db, 'page', id)),
    findMetaBySlug: (db, slug) => unsafeCast<PageMetaRow | null>(findEntityMetaBySlug(db, 'page', slug)),
    findMetaBySlugForUpdate: (db, slug) => unsafeCast<PageMetaRow | null>(findEntityMetaBySlug(db, 'page', slug)),
    findPublicMetaBySlug: (db, slug) => unsafeCast<PageMetaRow | null>(findPublicEntityMetaBySlug(db, 'page', slug)),
    insertMeta: (db, values) => unsafeCast<PageMetaRow>(insertEntityMeta(db, 'page', values)),
    updateMetaById: (db, id, patch) => unsafeCast<PageMetaRow | null>(updateEntityMetaById(db, 'page', id, patch)),
    softDeleteMeta: (db, id) => softDeleteEntityMeta(db, 'page', id),
    restoreMeta: (db, id) => restoreEntityMeta(db, 'page', id),
  },
  defaultAdminListLimit: 100,
  access: {
    assertAccess: assertPageExists,
    canPreviewDraft: (viewer) => viewer?.role === 'admin',
  },
  audit: { loggerScope: 'audit.cms.pages', metaIdKey: 'pageMetaId' },
  preview: {
    project: (meta, revision) => toCmsPage(meta, revision),
    async afterPublish(db, meta) {
      invalidateContent({ entity: 'page' }, pageOgTarget(meta))
    },
  },
  adminDto: {
    project: toAdminPageDto,
  },
  mutations: {
    insertExtras: (input) => ({
      showFriends: input.showFriends ?? false,
    }),
    updateExtras: (input, existing) => ({
      showFriends: input.showFriends ?? existing.showFriends,
    }),
    async afterMutation(db, meta) {
      invalidateContent({ entity: 'page' }, isLive(meta) ? pageOgTarget(meta) : null)
    },
    async afterRestore(_db) {
      invalidateContent({ entity: 'page' })
      return undefined
    },
  },
}

export const pageLifecycleAdapter = makeContentEntityAdapter(pageDescriptor)

export const pageMutations = makeEntityMutations(pageDescriptor)
