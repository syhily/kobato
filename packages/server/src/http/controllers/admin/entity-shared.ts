import type { AuditedSimpleEntity } from '@kobato/api/contracts/admin/audit'
import type { ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { KobatoProcedureErrors } from '@kobato/api/rpc/error-map'
import type { Database } from '@kobato/db/sqlite/database'
import type { ViewerIdentity } from '@kobato/server/domains/auth/rbac'
import type { AuthedHandlerContext, HandlerContext } from '@kobato/server/http/request-context'
import type { MergedContext, ORPCErrorConstructorMap, ProcedureHandler } from '@orpc/server'

import { idFromString } from '@kobato/api/floor/utils/id'
import { fromKeyValues } from '@kobato/api/floor/utils/type-guards'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/services/record'
import { localizedOrpcError } from '@kobato/server/http/orpc-base'

export type EntityVerbContext = MergedContext<HandlerContext, AuthedHandlerContext>

export type EntityVerbHandler<TInput, TOutput> = ProcedureHandler<
  EntityVerbContext,
  TInput,
  TOutput,
  ORPCErrorConstructorMap<KobatoProcedureErrors>
>

const ENTITY_AUDIT_ACTIONS: {
  [E in AuditedSimpleEntity]: { created: `${E}_created`; updated: `${E}_updated`; deleted: `${E}_deleted` }
} = {
  tag: { created: 'tag_created', updated: 'tag_updated', deleted: 'tag_deleted' },
  friend: { created: 'friend_created', updated: 'friend_updated', deleted: 'friend_deleted' },
  category: { created: 'category_created', updated: 'category_updated', deleted: 'category_deleted' },
}

export interface SimpleEntityVerbs<
  TWireInput extends { id?: string },
  TDto extends { id: string },
  TKey extends string,
> {
  upsert: EntityVerbHandler<TWireInput, { [K in TKey]: TDto }>
  delete: EntityVerbHandler<{ id: string }, void>
}

export interface MakeSimpleEntityVerbsOptions<
  TWireInput extends { id?: string },
  TDomainInput,
  TDto extends { id: string },
  TKey extends string,
> {
  entity: AuditedSimpleEntity
  key: TKey
  notFoundMessage: UiMessageId
  notFoundParams?: ErrorMessageParams
  passViewer: boolean
  domainInput: (id: number | undefined, input: TWireInput) => TDomainInput
  upsert: (db: Database, input: TDomainInput, viewer?: ViewerIdentity) => Promise<TDto>
  remove: (db: Database, id: number, viewer?: ViewerIdentity) => Promise<boolean>
}

export function makeSimpleEntityVerbs<
  TWireInput extends { id?: string },
  TDomainInput,
  TDto extends { id: string },
  TKey extends string,
>(
  options: MakeSimpleEntityVerbsOptions<TWireInput, TDomainInput, TDto, TKey>,
): SimpleEntityVerbs<TWireInput, TDto, TKey> {
  const { entity, key, notFoundMessage, notFoundParams, passViewer, domainInput, upsert, remove } = options
  const viewerOf = (context: EntityVerbContext): ViewerIdentity | undefined => (passViewer ? context.viewer : undefined)
  const actions = ENTITY_AUDIT_ACTIONS[entity]

  return {
    upsert: async ({ context, input }) => {
      const id = input.id !== undefined ? idFromString(input.id) : undefined
      const dto = await upsert(context.db, domainInput(id, input), viewerOf(context))
      recordAuditEventFromContext(context, {
        action: id === undefined ? actions.created : actions.updated,
        resourceType: entity,
        resourceId: dto.id,
      })
      const entries: Array<[TKey, TDto]> = [[key, dto]]
      return fromKeyValues(entries)
    },
    delete: async ({ context, input }) => {
      const ok = await remove(context.db, idFromString(input.id), viewerOf(context))
      if (!ok) {
        throw localizedOrpcError(context, 'NOT_FOUND', notFoundMessage, notFoundParams)
      }
      recordAuditEventFromContext(context, {
        action: actions.deleted,
        resourceType: entity,
        resourceId: input.id,
      })
    },
  }
}
