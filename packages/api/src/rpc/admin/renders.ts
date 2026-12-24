import {
  adminRenderBatchInput,
  adminRenderMathInput,
  adminRenderMathOutputDto,
  adminRenderReindexOutputDto,
  adminRenderReprojectOutputDto,
} from '@kobato/api/contracts/admin/renders'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminRendersContract = {
  math: defineMutation().input(adminRenderMathInput).output(adminRenderMathOutputDto),
  reindexSearch: defineMutation().input(adminRenderBatchInput).output(adminRenderReindexOutputDto),
  reprojectBodies: defineMutation().input(adminRenderBatchInput).output(adminRenderReprojectOutputDto),
}
