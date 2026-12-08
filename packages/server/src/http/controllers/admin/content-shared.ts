import type { ContentRestoreResult } from '@kobato/api/contracts/admin/content-entity'
import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { Database } from '@kobato/db/sqlite/database'
import type { ViewerIdentity } from '@kobato/server/domains/auth/rbac'
import type { UpsertMetaInputBase } from '@kobato/server/domains/content/entities/descriptor'
import type { EntityMutations } from '@kobato/server/domains/content/entities/mutate'
import type { ContentType } from '@kobato/server/domains/content/schemas/revision'
import type { EntityVerbContext, EntityVerbHandler } from '@kobato/server/http/controllers/admin/entity-shared'

import { idFromString } from '@kobato/api/floor/utils/id'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { localizedOrpcError } from '@kobato/server/http/orpc-base'
import { formatWarningDescriptors } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

export interface ContentEntityVerbs<
  TWireInput extends { id?: string },
  TAdminDto extends { id: string },
  TKey extends string,
> {
  delete: EntityVerbHandler<{ id: string }, void>
  restore: EntityVerbHandler<{ id: string }, ContentRestoreResult>
  unpublish: EntityVerbHandler<{ id: string }, { [K in TKey]: TAdminDto }>
  listRevisions: EntityVerbHandler<{ id: string }, { revisions: AdminRevisionDto[] }>
  upsertMeta: EntityVerbHandler<TWireInput, { [K in TKey]: TAdminDto }>
}

export interface MakeContentEntityVerbsOptions<
  TWireInput extends { id?: string },
  TInput extends UpsertMetaInputBase,
  TAdminDto extends { id: string },
  TKey extends string,
> {
  mutations: EntityMutations<TInput, TAdminDto>
  listRevisionsForAdmin: (db: Database, id: number, viewer?: ViewerIdentity) => Promise<AdminRevisionDto[]>
  passViewer: boolean
  project: (dto: TAdminDto) => { [K in TKey]: TAdminDto }
  metaFromWire: (input: TWireInput) => TInput
}

type ContentAuditActionSets = {
  [C in ContentType]: {
    created: `${C}_created`
    metaUpdated: `${C}_meta_updated`
    deleted: `${C}_deleted`
    restored: `${C}_restored`
    unpublished: `${C}_unpublished`
  }
}

const CONTENT_AUDIT_ACTIONS: ContentAuditActionSets = {
  post: {
    created: 'post_created',
    metaUpdated: 'post_meta_updated',
    deleted: 'post_deleted',
    restored: 'post_restored',
    unpublished: 'post_unpublished',
  },
  page: {
    created: 'page_created',
    metaUpdated: 'page_meta_updated',
    deleted: 'page_deleted',
    restored: 'page_restored',
    unpublished: 'page_unpublished',
  },
}

export function makeContentEntityVerbs<
  TWireInput extends { id?: string },
  TInput extends UpsertMetaInputBase,
  TAdminDto extends { id: string },
  TKey extends string,
>(
  options: MakeContentEntityVerbsOptions<TWireInput, TInput, TAdminDto, TKey>,
): ContentEntityVerbs<TWireInput, TAdminDto, TKey> {
  const { mutations, listRevisionsForAdmin, passViewer, project, metaFromWire } = options
  const { entityType } = mutations
  const viewerOf = (context: EntityVerbContext): ViewerIdentity | undefined => (passViewer ? context.viewer : undefined)
  const actions = CONTENT_AUDIT_ACTIONS[entityType]

  return {
    delete: async ({ context, input }) => {
      const result = await mutations.remove(context.db, idFromString(input.id), viewerOf(context))
      if (!result.deleted) {
        throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotFound', { entity: entityType })
      }
      recordAuditEventFromContext(context, {
        action: actions.deleted,
        resourceType: entityType,
        resourceId: input.id,
      })
    },
    restore: async ({ context, input }) => {
      const result = await mutations.restore(context.db, idFromString(input.id), viewerOf(context))
      if (!result.restored) {
        throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotDeleted', { entity: entityType })
      }
      recordAuditEventFromContext(context, {
        action: actions.restored,
        resourceType: entityType,
        resourceId: input.id,
      })
      return {
        success: true,
        warning: formatWarningDescriptors(
          result.warningDescriptors ?? [],
          createServerTranslator(context.localization.locale),
        ),
      }
    },
    unpublish: async ({ context, input }) => {
      const { dto, unpublished } = await mutations.unpublish(context.db, idFromString(input.id), viewerOf(context))
      if (unpublished) {
        recordAuditEventFromContext(context, {
          action: actions.unpublished,
          resourceType: entityType,
          resourceId: input.id,
        })
      }
      return project(dto)
    },
    listRevisions: async ({ context, input }) => {
      const revisions = await listRevisionsForAdmin(context.db, idFromString(input.id), viewerOf(context))
      return { revisions }
    },
    upsertMeta: async ({ context, input }) => {
      const meta = metaFromWire(input)
      const sessionUserId = idFromString(context.viewer.id)
      const dto =
        input.id === undefined
          ? await mutations.create(context.db, meta, sessionUserId, viewerOf(context))
          : await mutations.update(context.db, { ...meta, id: idFromString(input.id) }, viewerOf(context))
      recordAuditEventFromContext(context, {
        action: input.id === undefined ? actions.created : actions.metaUpdated,
        resourceType: entityType,
        resourceId: dto.id,
      })
      return project(dto)
    },
  }
}
