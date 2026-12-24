import type { RpcProcedureAccess } from '@kobato/api/rpc/define-procedure'

import { saveBodyInput, saveResultOutput } from '@kobato/api/contracts/admin/revision'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export function revisionContract(access: RpcProcedureAccess, entity?: 'post' | 'page') {
  const saveDraft = defineMutation({ access }).input(saveBodyInput).output(saveResultOutput)
  const publishLatest = defineMutation({ access }).input(saveBodyInput).output(saveResultOutput)
  if (entity === undefined) {
    return { saveDraft, publishLatest }
  }
  return {
    saveDraft: saveDraft.meta(
      auditMeta(saveBodyInput, saveResultOutput, {
        resourceType: entity,
        action: (_input, output) => (output.status === 'saved' ? `${entity}_draft_saved` : null),
        resourceId: (input) => input.id,
      }),
    ),
    publishLatest: publishLatest.meta(
      auditMeta(saveBodyInput, saveResultOutput, {
        resourceType: entity,
        action: (_input, output) => (output.status === 'saved' ? `${entity}_published` : null),
        resourceId: (input) => input.id,
        details: (input) => ({ publishedAt: input.publishedAt }),
      }),
    ),
  }
}

export type RevisionContract = ReturnType<typeof revisionContract>
