import type { RpcProcedureAccess } from '@kobato/api/rpc/define-procedure'

import { saveBodyInput, saveResultOutput } from '@kobato/api/contracts/admin/revision'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export function revisionContract(access: RpcProcedureAccess) {
  return {
    saveDraft: defineMutation({ access }).input(saveBodyInput).output(saveResultOutput),
    publishLatest: defineMutation({ access }).input(saveBodyInput).output(saveResultOutput),
  }
}

export type RevisionContract = ReturnType<typeof revisionContract>
