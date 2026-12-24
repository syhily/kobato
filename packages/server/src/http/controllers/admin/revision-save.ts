import type { AuditAction } from '@kobato/api/contracts/admin/audit'
import type { Actor } from '@kobato/server/domains/identity/service'
import type { SaveBodyInput, SaveBodyOutcome, SaveBodyResult } from '@kobato/server/domains/publishing/lifecycle'
import type { AuthedHandlerContext } from '@kobato/server/http/request-context'

import { idFromString } from '@kobato/api/floor/utils/id'
import { recordAuditEventFromContext } from '@kobato/server/domains/audit/service'
import { toActor } from '@kobato/server/domains/identity/service'
import { getPublicMusicMetasByIds } from '@kobato/server/domains/music/query'
import { formatWarningDescriptors } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

function localizeSaveResult(result: SaveBodyOutcome, context: AuthedHandlerContext): SaveBodyResult {
  const { warningDescriptors, ...rest } = result
  const warning = formatWarningDescriptors(warningDescriptors, createServerTranslator(context.localization.locale))
  return warning === undefined ? rest : { ...rest, warning }
}

export async function runRevisionSave(
  context: AuthedHandlerContext,
  options: {
    input: {
      id: string
      body: unknown
      expectedClientRevisionToken?: string | null
      force?: boolean
      publishedAt?: string
    }
    mode: 'draft' | 'publish'
    auditAction: AuditAction
    resourceType: string
    save: (
      db: AuthedHandlerContext['db'],
      input: SaveBodyInput,
      mode: 'draft' | 'publish',
      actor: Actor,
    ) => Promise<SaveBodyOutcome>
  },
): Promise<SaveBodyResult> {
  const { input } = options
  const actor = toActor(context.viewer)
  const result = await options.save(
    context.db,
    {
      entityId: idFromString(input.id),
      body: input.body,
      resolveMusicEmbeds: (playerIds) => getPublicMusicMetasByIds(context.db, playerIds),
      expectedClientRevisionToken: input.expectedClientRevisionToken ?? undefined,
      force: input.force,
      authorId: actor.id,
      settings: context.settings,
      publishedAt: input.publishedAt !== undefined ? new Date(input.publishedAt) : undefined,
    },
    options.mode,
    actor,
  )
  if (result.status === 'saved') {
    recordAuditEventFromContext(context, {
      action: options.auditAction,
      resourceType: options.resourceType,
      resourceId: input.id,
      ...(options.mode === 'publish' ? { details: { publishedAt: input.publishedAt } } : {}),
    })
  }
  return localizeSaveResult(result, context)
}
