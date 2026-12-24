import { saveBodyInput, saveResultOutput } from '../../contracts/admin/revision'
import { defineMutation } from '../define-procedure'

export function revisionContract() {
  return {
    saveDraft: defineMutation().input(saveBodyInput).output(saveResultOutput),
    publishLatest: defineMutation().input(saveBodyInput).output(saveResultOutput),
  }
}

export type RevisionContract = ReturnType<typeof revisionContract>
