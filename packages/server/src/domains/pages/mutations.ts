import type { AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { Page } from '@kobato/api/floor/catalog/model'
import type { Database } from '@kobato/db/sqlite/database'
import type { PageMetaRow } from '@kobato/db/sqlite/types'
import type { MetaWriteInput } from '@kobato/server/domains/content/schemas/meta-fields'

import {
  createEntityWithSlug,
  restoreEntityReclaimingSlug,
  softDeleteEntityWithSlug,
  updateEntityWithSlug,
} from '@kobato/db/sqlite/operations/content/entity-lifecycle'
import {
  findEntityMetaById,
  findPublicEntityMetaBySlug,
  SlugOccupiedError,
  updateEntityMetaById,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import { invalidateContent } from '@kobato/server/domains/content/invalidate'
import {
  type DraftPreviewResult,
  type SaveBodyInput,
  type SaveBodyOutcome,
  loadDraftPreviewBySlug,
  recordForceOverwriteAudit,
  saveBody,
  type RevisionLifecycle,
} from '@kobato/server/domains/content/lifecycle'
import { rescheduleScheduledPublish } from '@kobato/server/domains/content/scheduled-publish'
import { isLive } from '@kobato/server/domains/content/schemas/live-gate'
import { resolveContentLanguage } from '@kobato/server/domains/content/schemas/meta-fields'
import { rethrowSlugConflict } from '@kobato/server/domains/content/slug-conflict'
import { toAdminPageDto, toCmsPage } from '@kobato/server/domains/pages/projection'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { getLogger } from '@kobato/server/infra/logger'
import { resolveSlug } from '@kobato/server/infra/slug/resolve'

export interface PageMetaWriteInput extends MetaWriteInput {
  showFriends?: boolean
}

function assertPageExists(meta: PageMetaRow | null): asserts meta is PageMetaRow {
  if (meta === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
  }
}

export function canPreviewPageDraft(viewer: { role: string } | undefined): boolean {
  return viewer?.role === 'admin'
}

function pageOgTarget(meta: PageMetaRow) {
  return {
    slug: meta.slug,
    title: meta.title,
    summary: meta.summary || requireSettingsSection('siteIdentity').description,
    cover: meta.cover,
  }
}

function findPageMetaById(db: Database, id: number): PageMetaRow | null {
  return findEntityMetaById(db, 'page', id)
}

function rethrowPageSlugConflict(err: unknown, slug: string): never {
  if (err instanceof SlugOccupiedError) {
    throw new DomainError(
      'CONFLICT',
      descriptorFor('content.error.slugTakenByEntity', { slug, entity: err.occupantType }),
    )
  }
  rethrowSlugConflict(err, 'page', slug)
}

export async function createPageMeta(
  db: Database,
  input: PageMetaWriteInput,
  authorId: number | null,
): Promise<AdminPageDto> {
  const contentLanguage = resolveContentLanguage(input.contentLanguage)
  const slug = resolveSlug(input.slug, input.title, { entity: 'page' })
  const now = new Date()
  try {
    const row = createEntityWithSlug(db, {
      entityType: 'page',
      slug,
      values: {
        slug,
        title: input.title,
        summary: input.summary ?? '',
        cover: input.cover ?? '',
        og: input.og ?? null,
        published: false,
        commentsEnabled: input.commentsEnabled ?? true,
        webmentionsEnabled: input.webmentionsEnabled ?? true,
        showToc: input.showToc ?? false,
        showUpdated: input.showUpdated ?? false,
        contentLanguage: contentLanguage ?? null,
        publishedAt: input.publishedAt ?? now,
        authorId,
        showFriends: input.showFriends ?? false,
      },
    })
    invalidateContent({ entity: 'page' }, isLive(row) ? pageOgTarget(row) : null)
    return toAdminPageDto(row)
  } catch (err) {
    rethrowPageSlugConflict(err, slug)
  }
}

export async function updatePageMeta(db: Database, input: PageMetaWriteInput & { id: number }): Promise<AdminPageDto> {
  const id = input.id
  const contentLanguage = resolveContentLanguage(input.contentLanguage)
  const slug = resolveSlug(input.slug, input.title, { entity: 'page' })
  const existing = findPageMetaById(db, id)
  assertPageExists(existing)
  const now = new Date()
  try {
    const updated = updateEntityWithSlug(db, {
      entityType: 'page',
      id,
      slug,
      slugChanged: existing.slug !== slug,
      patch: {
        slug,
        title: input.title,
        summary: input.summary ?? existing.summary,
        cover: input.cover ?? existing.cover,
        og: input.og === undefined ? existing.og : input.og,
        commentsEnabled: input.commentsEnabled ?? existing.commentsEnabled,
        webmentionsEnabled: input.webmentionsEnabled ?? existing.webmentionsEnabled,
        showToc: input.showToc ?? existing.showToc,
        showUpdated: input.showUpdated ?? existing.showUpdated,
        contentLanguage: contentLanguage === undefined ? existing.contentLanguage : contentLanguage,
        publishedAt: input.publishedAt === undefined ? existing.publishedAt : (input.publishedAt ?? now),
        ...(input.publishedAt === null ? { published: false } : {}),
        showFriends: input.showFriends ?? existing.showFriends,
      },
    })
    if (updated === null) {
      throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
    }
    invalidateContent({ entity: 'page' }, isLive(updated) ? pageOgTarget(updated) : null)
    rescheduleScheduledPublish()
    return toAdminPageDto(updated)
  } catch (err) {
    rethrowPageSlugConflict(err, slug)
  }
}

export async function deletePageMeta(db: Database, id: number): Promise<{ deleted: boolean }> {
  const meta = findPageMetaById(db, id)
  assertPageExists(meta)
  const deleted = softDeleteEntityWithSlug(db, 'page', id)
  if (deleted) {
    invalidateContent({ entity: 'page' }, isLive(meta) ? pageOgTarget(meta) : null)
    rescheduleScheduledPublish()
  }
  return { deleted }
}

export async function restorePageMeta(
  db: Database,
  id: number,
): Promise<{ restored: boolean; warningDescriptors?: ErrorMessageDescriptor[] }> {
  const meta = findPageMetaById(db, id)
  assertPageExists(meta)
  const result = restoreEntityReclaimingSlug(db, 'page', id)
  if (!result.restored || result.meta === null) {
    return { restored: result.restored }
  }
  const restoredMeta = result.meta
  let slugWarning: ErrorMessageDescriptor | undefined
  if (result.slugConflict !== undefined) {
    slugWarning = descriptorFor('content.warning.slugTakenOnRestore', {
      slug: restoredMeta.slug,
      occupant: result.slugConflict.occupantType,
      target: 'page',
    })
  } else if (result.slugStolen === true) {
    slugWarning = descriptorFor('content.warning.slugStolenOnRestore', {
      slug: restoredMeta.slug,
      target: 'page',
    })
  }
  invalidateContent({ entity: 'page' })
  rescheduleScheduledPublish()
  return {
    restored: result.restored,
    ...(slugWarning === undefined ? {} : { warningDescriptors: [slugWarning] }),
  }
}

export async function unpublishPageMeta(
  db: Database,
  id: number,
): Promise<{ unpublished: boolean; dto: AdminPageDto }> {
  const existing = findPageMetaById(db, id)
  assertPageExists(existing)
  if (!existing.published) {
    return { unpublished: false, dto: toAdminPageDto(existing) }
  }
  const updated = updateEntityMetaById(db, 'page', id, { published: false })
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: 'page' }))
  }
  invalidateContent({ entity: 'page' }, isLive(updated) ? pageOgTarget(updated) : null)
  rescheduleScheduledPublish()
  return { unpublished: true, dto: toAdminPageDto(updated) }
}

export const pageRevisionLifecycle: RevisionLifecycle<PageMetaRow, Page, { role: string }> = {
  entityType: 'page',
  findMetaById: findPageMetaById,
  findPublicMetaBySlug(db, slug) {
    return findPublicEntityMetaBySlug(db, 'page', slug)
  },
  assertAccess(meta) {
    assertPageExists(meta)
  },
  canPreviewDraft: canPreviewPageDraft,
  projectPreview: toCmsPage,
  recordForceOverwrite(entry) {
    recordForceOverwriteAudit(getLogger('audit.cms.pages'), 'pageMetaId', entry)
  },
  async afterPublish(_db, meta) {
    invalidateContent({ entity: 'page' }, pageOgTarget(meta))
  },
}

export function savePageBody(db: Database, input: SaveBodyInput, mode: 'draft' | 'publish'): Promise<SaveBodyOutcome> {
  return saveBody(db, pageRevisionLifecycle, input, mode)
}

export function loadPageDraftPreview(
  db: Database,
  slug: string,
  viewer?: { role: string },
): Promise<DraftPreviewResult<Page> | null> {
  return loadDraftPreviewBySlug<PageMetaRow, Page, { role: string }>(db, pageRevisionLifecycle, slug, viewer)
}
