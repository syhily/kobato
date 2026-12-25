import type { UpsertMetaBaseInput } from '@kobato/api/contracts/admin/content-admin-base'
import type { AdminPageDto } from '@kobato/api/contracts/admin/pages'
import type { AdminPostDto } from '@kobato/api/contracts/admin/posts'
import type { EntityType } from '@kobato/db/sqlite/target'
import type { AuthedHandlerContext } from '@kobato/server/http/request-context'

import { idFromString } from '@kobato/api/floor/utils/id'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { actorOf } from '@kobato/server/domains/identity/types'
import { listEntityRevisionsForAdmin } from '@kobato/server/domains/publishing/admin-query'
import { CONTENT_AUDIT_ACTIONS } from '@kobato/server/domains/publishing/audit'
import { metaDateFromWire, metaWriteInputFromWire } from '@kobato/server/domains/publishing/meta-fields'
import {
  deleteEntityMeta,
  restoreEntityMeta,
  saveEntityBody,
  saveEntityMeta,
  unpublishEntityMeta,
} from '@kobato/server/domains/publishing/mutations'
import { runRevisionSave } from '@kobato/server/http/controllers/admin/revision-save'
import { DomainError, descriptorFor, formatWarningDescriptors } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

interface IdInput {
  id: string
}

export function upsertEntityMetaForAdmin(
  kind: 'post',
  input: UpsertMetaBaseInput & {
    visible?: boolean
    categoryId?: number | null
    tags?: string[]
    alias?: string[]
    pinnedAt?: string | null
  },
  context: AuthedHandlerContext,
): Promise<{ post: AdminPostDto }>
export function upsertEntityMetaForAdmin(
  kind: 'page',
  input: UpsertMetaBaseInput & { showFriends?: boolean },
  context: AuthedHandlerContext,
): Promise<{ page: AdminPageDto }>
export function upsertEntityMetaForAdmin(
  kind: EntityType,
  input:
    | (UpsertMetaBaseInput & {
        visible?: boolean
        categoryId?: number | null
        tags?: string[]
        alias?: string[]
        pinnedAt?: string | null
      })
    | (UpsertMetaBaseInput & { showFriends?: boolean }),
  context: AuthedHandlerContext,
): Promise<{ post: AdminPostDto } | { page: AdminPageDto }> {
  const request:
    | {
        kind: 'post'
        input: Parameters<typeof upsertPost>[0]
        id: number | undefined
      }
    | { kind: 'page'; input: Parameters<typeof upsertPage>[0]; id: number | undefined } =
    kind === 'post'
      ? { kind, input, id: input.id === undefined ? undefined : idFromString(input.id) }
      : { kind, input, id: input.id === undefined ? undefined : idFromString(input.id) }
  if (request.kind === 'post') {
    return upsertPost(request.input, request.id, context)
  }
  return upsertPage(request.input, request.id, context)
}

async function upsertPost(
  input: UpsertMetaBaseInput & {
    visible?: boolean
    categoryId?: number | null
    tags?: string[]
    alias?: string[]
    pinnedAt?: string | null
  },
  id: number | undefined,
  context: AuthedHandlerContext,
): Promise<{ post: AdminPostDto }> {
  const dto = await saveEntityMeta({
    db: context.db,
    actor: actorOf(context.viewer),
    settings: context.settings,
    kind: 'post',
    id,
    input: {
      ...metaWriteInputFromWire(input),
      visible: input.visible,
      categoryId: input.categoryId,
      tags: input.tags,
      alias: input.alias,
      pinnedAt: metaDateFromWire(input.pinnedAt),
    },
  })
  return { post: dto }
}

async function upsertPage(
  input: UpsertMetaBaseInput & { showFriends?: boolean },
  id: number | undefined,
  context: AuthedHandlerContext,
): Promise<{ page: AdminPageDto }> {
  const dto = await saveEntityMeta({
    db: context.db,
    actor: actorOf(context.viewer),
    settings: context.settings,
    kind: 'page',
    id,
    input: { ...metaWriteInputFromWire(input), showFriends: input.showFriends },
  })
  return { page: dto }
}

export async function deleteEntityMetaForAdmin(
  kind: EntityType,
  input: IdInput,
  context: AuthedHandlerContext,
): Promise<void> {
  const base = {
    id: idFromString(input.id),
    db: context.db,
    actor: actorOf(context.viewer),
    settings: context.settings,
  }
  const result =
    kind === 'post'
      ? await deleteEntityMeta({ ...base, kind: 'post' })
      : await deleteEntityMeta({ ...base, kind: 'page' })
  if (!result.deleted) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotFound', { entity: kind }))
  }
}

export async function restoreEntityMetaForAdmin(
  kind: EntityType,
  input: IdInput,
  context: AuthedHandlerContext,
): Promise<{ success: true; warning?: string }> {
  const base = {
    id: idFromString(input.id),
    db: context.db,
    actor: actorOf(context.viewer),
    settings: context.settings,
  }
  const result =
    kind === 'post'
      ? await restoreEntityMeta({ ...base, kind: 'post' })
      : await restoreEntityMeta({ ...base, kind: 'page' })
  if (!result.restored) {
    throw new DomainError('NOT_FOUND', descriptorFor('content.error.entityNotDeleted', { entity: kind }))
  }
  return {
    success: true,
    warning: formatWarningDescriptors(
      result.warningDescriptors ?? [],
      createServerTranslator(context.localization.locale),
    ),
  }
}

export async function unpublishEntityMetaForAdmin(
  kind: 'post',
  input: IdInput,
  context: AuthedHandlerContext,
): Promise<{ post: AdminPostDto }>
export async function unpublishEntityMetaForAdmin(
  kind: 'page',
  input: IdInput,
  context: AuthedHandlerContext,
): Promise<{ page: AdminPageDto }>
export async function unpublishEntityMetaForAdmin(
  kind: EntityType,
  input: IdInput,
  context: AuthedHandlerContext,
): Promise<{ post: AdminPostDto } | { page: AdminPageDto }> {
  const base = {
    id: idFromString(input.id),
    db: context.db,
    actor: actorOf(context.viewer),
    settings: context.settings,
  }
  if (kind === 'post') {
    const { dto, unpublished } = await unpublishEntityMeta({ ...base, kind: 'post' })
    if (unpublished) {
      recordAuditEventFromContext(context, {
        action: CONTENT_AUDIT_ACTIONS.post.unpublished,
        resourceType: 'post',
        resourceId: input.id,
      })
    }
    return { post: dto }
  }
  const { dto, unpublished } = await unpublishEntityMeta({ ...base, kind: 'page' })
  if (unpublished) {
    recordAuditEventFromContext(context, {
      action: CONTENT_AUDIT_ACTIONS.page.unpublished,
      resourceType: 'page',
      resourceId: input.id,
    })
  }
  return { page: dto }
}

interface RevisionSaveInput {
  id: string
  body: unknown
  expectedClientRevisionToken?: string | null
  force?: boolean
  publishedAt?: string
}

export function saveEntityRevisionForAdmin(
  kind: EntityType,
  mode: 'draft' | 'publish',
  input: RevisionSaveInput,
  context: AuthedHandlerContext,
) {
  return runRevisionSave(context, {
    input,
    mode,
    resourceType: kind,
    save: (db, bodyInput, saveMode, actor) =>
      kind === 'post'
        ? saveEntityBody(db, 'post', bodyInput, saveMode, actor)
        : saveEntityBody(db, 'page', bodyInput, saveMode, actor),
  })
}

export async function listEntityRevisionsForAdminHandler(
  kind: EntityType,
  input: IdInput,
  context: AuthedHandlerContext,
) {
  const revisions =
    kind === 'post'
      ? await listEntityRevisionsForAdmin(context.db, 'post', idFromString(input.id), actorOf(context.viewer))
      : await listEntityRevisionsForAdmin(context.db, 'page', idFromString(input.id), actorOf(context.viewer))
  return { revisions }
}
