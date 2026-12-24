import { saveBodyInput, saveResultOutput } from '@kobato/api/contracts/admin/revision'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export function revisionContract() {
  return {
    saveDraft: defineMutation().input(saveBodyInput).output(saveResultOutput),
    publishLatest: defineMutation().input(saveBodyInput).output(saveResultOutput),
  }
}

export type RevisionContract = ReturnType<typeof revisionContract>
