import type { RpcProcedureAccess } from '@kobato/api/rpc/define-procedure'
import type { AnySchema } from '@orpc/contract'
import type z from 'zod'

import { contentRestoreResultDto } from '@kobato/api/contracts/admin/content-entity'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export interface ContentEntityVerbSchemas<
  TIdInput extends z.ZodType<{ id: string }>,
  TUnpublishOutput extends AnySchema,
  TListRevisionsOutput extends AnySchema,
> {
  readonly idInput: TIdInput
  readonly unpublishOutput: TUnpublishOutput
  readonly listRevisionsOutput: TListRevisionsOutput
}

export function contentEntityContract<
  TIdInput extends z.ZodType<{ id: string }>,
  TUnpublishOutput extends AnySchema,
  TListRevisionsOutput extends AnySchema,
>(
  schemas: ContentEntityVerbSchemas<TIdInput, TUnpublishOutput, TListRevisionsOutput>,
  access: RpcProcedureAccess,
  auditPrefix?: 'post' | 'page',
) {
  const deleteBuilder = defineMutation({ access }).input(schemas.idInput).output(voidOutput)
  const restoreBuilder = defineMutation({ access }).input(schemas.idInput).output(contentRestoreResultDto)
  const unpublish = defineMutation({ access }).input(schemas.idInput).output(schemas.unpublishOutput)
  const listRevisions = defineQuery({ access }).input(schemas.idInput).output(schemas.listRevisionsOutput)
  if (auditPrefix === undefined) {
    return { delete: deleteBuilder, restore: restoreBuilder, unpublish, listRevisions }
  }
  return {
    delete: deleteBuilder.meta(
      auditMeta(schemas.idInput, voidOutput, {
        resourceType: auditPrefix,
        action: `${auditPrefix}_deleted`,
        resourceId: (input) => input.id,
      }),
    ),
    restore: restoreBuilder.meta(
      auditMeta(schemas.idInput, contentRestoreResultDto, {
        resourceType: auditPrefix,
        action: `${auditPrefix}_restored`,
        resourceId: (input) => input.id,
      }),
    ),
    unpublish,
    listRevisions,
  }
}
