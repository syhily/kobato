import type { AuditAction } from '@kobato/api/contracts/admin/audit'
import type { RevisionContract } from '@kobato/api/rpc/admin/revision'

import { idFromString } from '@kobato/api/floor/utils/id'

import type { ContentEntityAdapter, SaveBodyOutcome, SaveBodyResult } from '../../../domains/content/lifecycle'
import type { ContractImplementer } from '../../contract-implementation'
import type { AuthedHandlerContext, HandlerContext } from '../../request-context'

import { recordAuditEventFromContext } from '../../../domains/audit/services/record'
import { saveBody } from '../../../domains/content/lifecycle'
import { getPublicMusicMetasByIds } from '../../../domains/music/services/read'
import { formatWarningDescriptors } from '../../../infra/http/errors'
import { createServerTranslator } from '../../../infra/i18n'
import { contentWrite } from '../../rpc-cache'

export interface RevisionRouterAudit {
  resourceType: string
  draftSavedAction: AuditAction
  publishedAction: AuditAction
}

type RevisionRouterImplementer<TBase extends string> = Pick<
  ContractImplementer<RevisionContract<TBase>, HandlerContext, AuthedHandlerContext>,
  'saveDraft' | 'publishLatest'
>

export interface MakeRevisionRouterOptions<TBase extends string, TMeta, TPreview> {
  impl: RevisionRouterImplementer<TBase>
  adapter: ContentEntityAdapter<TMeta, TPreview>
  audit: RevisionRouterAudit
  passViewerToSaveBody: boolean
}

function localizeSaveResult(result: SaveBodyOutcome, context: HandlerContext): SaveBodyResult {
  const { warningDescriptors, ...rest } = result
  const warning = formatWarningDescriptors(warningDescriptors, createServerTranslator(context.localization.locale))
  return warning === undefined ? rest : { ...rest, warning }
}

export function makeRevisionRouter<TBase extends string, TMeta, TPreview>(
  options: MakeRevisionRouterOptions<TBase, TMeta, TPreview>,
) {
  const { impl, adapter, audit, passViewerToSaveBody } = options

  const saveDraft = impl.saveDraft.handler(async ({ input, context }) => {
    const result = await saveBody(
      context.db,
      adapter,
      {
        entityId: idFromString(input.id),
        body: input.body,
        resolveMusicEmbeds: (playerIds) => getPublicMusicMetasByIds(context.db, playerIds),
        expectedClientRevisionToken: input.expectedClientRevisionToken ?? undefined,
        force: input.force,
        authorId: idFromString(context.viewer.id),
      },
      'draft',
      passViewerToSaveBody ? context.viewer : undefined,
    )
    if (result.status === 'saved') {
      recordAuditEventFromContext(context, {
        action: audit.draftSavedAction,
        resourceType: audit.resourceType,
        resourceId: input.id,
      })
    }
    return localizeSaveResult(result, context)
  })

  const publishLatest = impl.publishLatest.use(contentWrite).handler(async ({ input, context }) => {
    const result = await saveBody(
      context.db,
      adapter,
      {
        entityId: idFromString(input.id),
        body: input.body,
        resolveMusicEmbeds: (playerIds) => getPublicMusicMetasByIds(context.db, playerIds),
        expectedClientRevisionToken: input.expectedClientRevisionToken ?? undefined,
        force: input.force,
        authorId: idFromString(context.viewer.id),
        publishedAt: input.publishedAt !== undefined ? new Date(input.publishedAt) : undefined,
      },
      'publish',
      passViewerToSaveBody ? context.viewer : undefined,
    )
    if (result.status === 'saved') {
      recordAuditEventFromContext(context, {
        action: audit.publishedAction,
        resourceType: audit.resourceType,
        resourceId: input.id,
        details: { publishedAt: input.publishedAt },
      })
    }
    return localizeSaveResult(result, context)
  })

  return { saveDraft, publishLatest }
}
