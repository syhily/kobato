import {
  adminRenderBatchInput,
  adminRenderMathInput,
  adminRenderMathOutputDto,
  adminRenderReindexOutputDto,
  adminRenderReprojectOutputDto,
} from '@kobato/api/contracts/admin/renders'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminRendersContract = {
  math: defineMutation({ access: 'admin' }).input(adminRenderMathInput).output(adminRenderMathOutputDto),
  reindexSearch: defineMutation({ access: 'admin' }).input(adminRenderBatchInput).output(adminRenderReindexOutputDto),
  reprojectBodies: defineMutation({ access: 'admin' })
    .input(adminRenderBatchInput)
    .output(adminRenderReprojectOutputDto),
}
