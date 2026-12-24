import {
  adminRenderBatchInput,
  adminRenderMathInput,
  adminRenderMathOutputDto,
  adminRenderReindexOutputDto,
  adminRenderReprojectOutputDto,
} from '@kobato/api/contracts/admin/renders'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const adminRendersContract = {
  math: defineMutation({ access: 'admin' }).input(adminRenderMathInput).output(adminRenderMathOutputDto),
  reindexSearch: defineMutation({ access: 'admin' })
    .input(adminRenderBatchInput)
    .output(adminRenderReindexOutputDto)
    .meta(
      auditMeta(adminRenderBatchInput, adminRenderReindexOutputDto, {
        resourceType: 'search',
        action: 'search_reindexed',
      }),
    ),
  reprojectBodies: defineMutation({ access: 'admin' })
    .input(adminRenderBatchInput)
    .output(adminRenderReprojectOutputDto)
    .meta(
      auditMeta(adminRenderBatchInput, adminRenderReprojectOutputDto, {
        resourceType: 'cache',
        action: 'body_projection_rebuilt',
      }),
    ),
}
