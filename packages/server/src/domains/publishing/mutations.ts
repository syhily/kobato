import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { Actor } from '@kobato/server/domains/identity/types'
import type { DraftPreviewResult, SaveBodyInput, SaveBodyOutcome } from '@kobato/server/domains/publishing/lifecycle'
import type {
  AdminDtoFor,
  CmsModelFor,
  EntityMetaPolicy,
  PageEntityMetaInput,
  PostEntityMetaInput,
} from '@kobato/server/domains/publishing/policy'

import {
  type EntityMetaRow,
  findEntityMetaById,
  updateEntityMetaById,
} from '@kobato/db/sqlite/operations/content/entity-meta'
import { restoreEntityReclaimingSlug, softDeleteEntityWithSlug } from '@kobato/server/domains/publishing/entity-store'
import {
  loadDraftPreviewBySlug,
  restoreSlugWarningDescriptors,
  rethrowSlugConflict,
  revisionLifecycleForPolicy,
  saveBody,
} from '@kobato/server/domains/publishing/lifecycle'
import { isLive } from '@kobato/server/domains/publishing/live-gate'
import { resolveContentLanguage } from '@kobato/server/domains/publishing/meta-fields'
import { ENTITY_META_POLICIES, entityMetaPolicy } from '@kobato/server/domains/publishing/policy'
import { rescheduleScheduledPublish } from '@kobato/server/domains/publishing/scheduled-publish'
import { invalidateContent } from '@kobato/server/domains/publishing/service'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'
import { resolveSlug } from '@kobato/server/infra/slug/resolve'

function assertMetaAccess<T extends EntityType>(
  policy: EntityMetaPolicy<T>,
  meta: EntityMetaRow<T> | null,
  actor: Actor,
): asserts meta is EntityMetaRow<T> {
  policy.assertAccess(meta, actor)
}

export interface EntityMetaFlowContext {
  db: Database
  actor: Actor
  settings: BlogSettingsBundle | null
  authorId?: number | null
}

export type SaveEntityMetaRequest =
  | (EntityMetaFlowContext & { kind: 'post'; id?: number; input: PostEntityMetaInput })
  | (EntityMetaFlowContext & { kind: 'page'; id?: number; input: PageEntityMetaInput })

export function saveEntityMeta(request: SaveEntityMetaRequest & { kind: 'post' }): Promise<AdminDtoFor<'post'>>
export function saveEntityMeta(request: SaveEntityMetaRequest & { kind: 'page' }): Promise<AdminDtoFor<'page'>>
export function saveEntityMeta(request: SaveEntityMetaRequest): Promise<AdminDtoFor<EntityType>>
export function saveEntityMeta(request: SaveEntityMetaRequest): Promise<AdminDtoFor<EntityType>> {
  switch (request.kind) {
    case 'post':
      return saveMetaWithPolicy(request, ENTITY_META_POLICIES.post)
    case 'page':
      return saveMetaWithPolicy(request, ENTITY_META_POLICIES.page)
  }
}

async function saveMetaWithPolicy<T extends EntityType>(
  request: Extract<SaveEntityMetaRequest, { kind: T }>,
  policy: EntityMetaPolicy<T>,
): Promise<AdminDtoFor<T>> {
  const { db, actor, input, settings } = request
  const slug = resolveSlug(input.slug, input.title, { entity: policy.kind })
  const contentLanguage = resolveContentLanguage(input.contentLanguage)
  const now = new Date()
  await policy.assertValidAssociations(db, input)
  try {
    if (request.id === undefined) {
      const row = policy.insertWithSlug(
        db,
        policy.buildCreateValues(input, { slug, contentLanguage, now }, actor, request.authorId),
        slug,
        policy.tagSeeds(input),
      )
      await policy.onMetaChange(db, row, 'create', settings)
      return await policy.toAdminDto(db, row)
    }
    const existing = findEntityMetaById(db, policy.kind, request.id)
    assertMetaAccess(policy, existing, actor)
    if (existing === null) {
      throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: policy.kind }))
    }
    const updated = policy.updateWithSlug(
      db,
      existing.id,
      policy.buildUpdatePatch(input, { slug, contentLanguage, now }, existing),
      slug,
      existing.slug !== slug,
      policy.tagSeeds(input),
    )
    if (updated === null) {
      throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: policy.kind }))
    }
    await policy.onMetaChange(db, updated, 'update', settings)
    rescheduleScheduledPublish()
    return await policy.toAdminDto(db, updated)
  } catch (err) {
    rethrowSlugConflict(err, policy.kind, slug)
  }
}

export function deleteEntityMeta(
  request: EntityMetaFlowContext & { kind: 'post'; id: number },
): Promise<{ deleted: boolean }>
export function deleteEntityMeta(
  request:
    | (EntityMetaFlowContext & { kind: 'post'; id: number })
    | (EntityMetaFlowContext & { kind: 'page'; id: number }),
): Promise<{ deleted: boolean }>
export function deleteEntityMeta(
  request: EntityMetaFlowContext & { kind: 'page'; id: number },
): Promise<{ deleted: boolean }>
export function deleteEntityMeta(
  request:
    | (EntityMetaFlowContext & { kind: 'post'; id: number })
    | (EntityMetaFlowContext & { kind: 'page'; id: number }),
): Promise<{ deleted: boolean }> {
  switch (request.kind) {
    case 'post':
      return deleteMetaWithPolicy(request, ENTITY_META_POLICIES.post)
    case 'page':
      return deleteMetaWithPolicy(request, ENTITY_META_POLICIES.page)
  }
}

async function deleteMetaWithPolicy<T extends EntityType>(
  request: EntityMetaFlowContext & { kind: T; id: number },
  policy: EntityMetaPolicy<T>,
): Promise<{ deleted: boolean }> {
  const meta = findEntityMetaById(request.db, policy.kind, request.id)
  assertMetaAccess(policy, meta, request.actor)
  const deleted = softDeleteEntityWithSlug(request.db, policy.kind, request.id)
  if (deleted && meta !== null) {
    invalidateContent({ entity: policy.kind }, isLive(meta) ? policy.ogTarget(meta, request.settings) : null)
    rescheduleScheduledPublish()
  }
  return { deleted }
}

export function restoreEntityMeta(
  request: EntityMetaFlowContext & { kind: 'post'; id: number },
): Promise<{ restored: boolean; warningDescriptors?: ErrorMessageDescriptor[] }>
export function restoreEntityMeta(
  request: EntityMetaFlowContext & { kind: 'page'; id: number },
): Promise<{ restored: boolean; warningDescriptors?: ErrorMessageDescriptor[] }>
export function restoreEntityMeta(
  request: EntityMetaFlowContext & { kind: EntityType; id: number },
): Promise<{ restored: boolean; warningDescriptors?: ErrorMessageDescriptor[] }>
export function restoreEntityMeta(
  request:
    | (EntityMetaFlowContext & { kind: 'post'; id: number })
    | (EntityMetaFlowContext & { kind: 'page'; id: number }),
): Promise<{ restored: boolean; warningDescriptors?: ErrorMessageDescriptor[] }> {
  switch (request.kind) {
    case 'post':
      return restoreMetaWithPolicy(request, ENTITY_META_POLICIES.post)
    case 'page':
      return restoreMetaWithPolicy(request, ENTITY_META_POLICIES.page)
  }
}

async function restoreMetaWithPolicy<T extends EntityType>(
  request: EntityMetaFlowContext & { kind: T; id: number },
  policy: EntityMetaPolicy<T>,
): Promise<{ restored: boolean; warningDescriptors?: ErrorMessageDescriptor[] }> {
  const meta = findEntityMetaById(request.db, policy.kind, request.id)
  assertMetaAccess(policy, meta, request.actor)
  const result = restoreEntityReclaimingSlug(request.db, policy.kind, request.id)
  const restoredMeta = result.meta === null ? null : findEntityMetaById(request.db, policy.kind, request.id)
  if (!result.restored || restoredMeta === null) {
    return { restored: result.restored }
  }
  const slugWarnings = restoreSlugWarningDescriptors(policy.kind, restoredMeta.slug, result)
  const restoreWarning = await policy.onRestored(request.db, restoredMeta, result.publishedRevision)
  rescheduleScheduledPublish()
  const warnings = restoreWarning === undefined ? slugWarnings : [...slugWarnings, restoreWarning]
  return { restored: result.restored, ...(warnings.length === 0 ? {} : { warningDescriptors: warnings }) }
}

export function unpublishEntityMeta(
  request: EntityMetaFlowContext & { kind: 'post'; id: number },
): Promise<{ unpublished: boolean; dto: AdminDtoFor<'post'> }>
export function unpublishEntityMeta(
  request: EntityMetaFlowContext & { kind: 'page'; id: number },
): Promise<{ unpublished: boolean; dto: AdminDtoFor<'page'> }>
export function unpublishEntityMeta(
  request: EntityMetaFlowContext & { kind: EntityType; id: number },
): Promise<{ unpublished: boolean; dto: AdminDtoFor<EntityType> }>
export function unpublishEntityMeta(
  request:
    | (EntityMetaFlowContext & { kind: 'post'; id: number })
    | (EntityMetaFlowContext & { kind: 'page'; id: number }),
): Promise<{ unpublished: boolean; dto: AdminDtoFor<EntityType> }> {
  switch (request.kind) {
    case 'post':
      return unpublishMetaWithPolicy(request, ENTITY_META_POLICIES.post)
    case 'page':
      return unpublishMetaWithPolicy(request, ENTITY_META_POLICIES.page)
  }
}

async function unpublishMetaWithPolicy<T extends EntityType>(
  request: EntityMetaFlowContext & { kind: T; id: number },
  policy: EntityMetaPolicy<T>,
): Promise<{ unpublished: boolean; dto: AdminDtoFor<T> }> {
  const existing = findEntityMetaById(request.db, policy.kind, request.id)
  policy.assertAccess(existing, request.actor)
  if (existing === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: policy.kind }))
  }
  if (!existing.published) {
    return { unpublished: false, dto: await policy.toAdminDto(request.db, existing) }
  }
  const updated = updateEntityMetaById(request.db, policy.kind, existing.id, { published: false })
  if (updated === null) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: policy.kind }))
  }
  await policy.onMetaChange(request.db, updated, 'unpublish', request.settings)
  rescheduleScheduledPublish()
  return { unpublished: true, dto: await policy.toAdminDto(request.db, updated) }
}

export function saveEntityBody(
  db: Database,
  kind: 'post',
  input: SaveBodyInput,
  mode: 'draft' | 'publish',
  actor: Actor,
): Promise<SaveBodyOutcome>
export function saveEntityBody(
  db: Database,
  kind: 'page',
  input: SaveBodyInput,
  mode: 'draft' | 'publish',
  actor: Actor,
): Promise<SaveBodyOutcome>
export function saveEntityBody(
  db: Database,
  kind: EntityType,
  input: SaveBodyInput,
  mode: 'draft' | 'publish',
  actor: Actor,
): Promise<SaveBodyOutcome> {
  return saveBody(db, revisionLifecycleForPolicy(entityMetaPolicy(kind)), input, mode, actor)
}

export function loadEntityDraftPreview(
  db: Database,
  kind: 'post',
  slug: string,
  actor: Actor,
): Promise<DraftPreviewResult<CmsModelFor<'post'>> | null>
export function loadEntityDraftPreview(
  db: Database,
  kind: 'page',
  slug: string,
  actor: Actor,
): Promise<DraftPreviewResult<CmsModelFor<'page'>> | null>
export function loadEntityDraftPreview(
  db: Database,
  kind: EntityType,
  slug: string,
  actor: Actor,
): Promise<DraftPreviewResult<CmsModelFor<EntityType>> | null> {
  return loadDraftPreviewBySlug(db, revisionLifecycleForPolicy(entityMetaPolicy(kind)), slug, actor)
}
