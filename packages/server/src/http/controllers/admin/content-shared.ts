import type { ContentRestoreResult } from '@kobato/api/contracts/admin/content-entity'
import type { AdminRevisionDto } from '@kobato/api/contracts/admin/revision'
import type { KobatoProcedureErrors } from '@kobato/api/rpc/error-map'
import type { Database } from '@kobato/db/sqlite/database'
import type { ViewerIdentity } from '@kobato/server/domains/auth/rbac'
import type { UpsertMetaInputBase } from '@kobato/server/domains/content/entities/descriptor'
import type { EntityMutations } from '@kobato/server/domains/content/entities/mutate'
import type { AuthedHandlerContext, HandlerContext } from '@kobato/server/http/orpc-base'
import type { MergedContext, ORPCErrorConstructorMap, ProcedureHandler } from '@orpc/server'

import { idFromString } from '@kobato/api/floor/utils/id'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { localizedOrpcError } from '@kobato/server/http/orpc-base'
import { formatWarningDescriptors } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

type ContentEntityVerbContext = MergedContext<HandlerContext, AuthedHandlerContext>

type ContentEntityVerbHandler<TInput, TOutput> = ProcedureHandler<
  ContentEntityVerbContext,
  TInput,
  TOutput,
  ORPCErrorConstructorMap<KobatoProcedureErrors>
>

export interface ContentEntityVerbs<TAdminDto extends object, TKey extends string> {
  delete: ContentEntityVerbHandler<{ id: string }, void>
  restore: ContentEntityVerbHandler<{ id: string }, ContentRestoreResult>
  unpublish: ContentEntityVerbHandler<{ id: string }, { [K in TKey]: TAdminDto }>
  listRevisions: ContentEntityVerbHandler<{ id: string }, { revisions: AdminRevisionDto[] }>
}

export interface MakeContentEntityVerbsOptions<
  TInput extends UpsertMetaInputBase,
  TAdminDto extends object,
  TKey extends string,
> {
  mutations: EntityMutations<TInput, TAdminDto>
  listRevisionsForAdmin: (db: Database, id: number, viewer?: ViewerIdentity) => Promise<AdminRevisionDto[]>
  passViewer: boolean
  projectUnpublish: (dto: TAdminDto) => { [K in TKey]: TAdminDto }
}

export function makeContentEntityVerbs<
  TInput extends UpsertMetaInputBase,
  TAdminDto extends object,
  TKey extends string,
>(options: MakeContentEntityVerbsOptions<TInput, TAdminDto, TKey>): ContentEntityVerbs<TAdminDto, TKey> {
  const { mutations, listRevisionsForAdmin, passViewer, projectUnpublish } = options
  const { entityType } = mutations
  const viewerOf = (context: ContentEntityVerbContext): ViewerIdentity | undefined =>
    passViewer ? context.viewer : undefined

  return {
    delete: async ({ context, input }) => {
      const result = await mutations.remove(context.db, idFromString(input.id), viewerOf(context))
      if (!result.deleted) {
        throw localizedOrpcError(context, 'NOT_FOUND', 'content.error.entityNotFound', { entity: entityType })
      }
      recordAuditEventFromContext(context, {
        action: `${entityType}_deleted`,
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
        action: `${entityType}_restored`,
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
      const dto = await mutations.unpublish(context.db, idFromString(input.id), viewerOf(context))
      recordAuditEventFromContext(context, {
        action: `${entityType}_unpublished`,
        resourceType: entityType,
        resourceId: input.id,
      })
      return projectUnpublish(dto)
    },
    listRevisions: async ({ context, input }) => {
      const revisions = await listRevisionsForAdmin(context.db, idFromString(input.id), viewerOf(context))
      return { revisions }
    },
  }
}
