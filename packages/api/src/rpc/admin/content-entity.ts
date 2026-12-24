import type { RpcProcedureAccess } from '@kobato/api/rpc/define-procedure'
import type { AnySchema } from '@orpc/contract'

import { contentRestoreResultDto } from '@kobato/api/contracts/admin/content-entity'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export interface ContentEntityVerbSchemas<
  TIdInput extends AnySchema,
  TUnpublishOutput extends AnySchema,
  TListRevisionsOutput extends AnySchema,
> {
  readonly idInput: TIdInput
  readonly unpublishOutput: TUnpublishOutput
  readonly listRevisionsOutput: TListRevisionsOutput
}

export function contentEntityContract<
  TIdInput extends AnySchema,
  TUnpublishOutput extends AnySchema,
  TListRevisionsOutput extends AnySchema,
>(schemas: ContentEntityVerbSchemas<TIdInput, TUnpublishOutput, TListRevisionsOutput>, access: RpcProcedureAccess) {
  return {
    delete: defineMutation({ access }).input(schemas.idInput).output(voidOutput),
    restore: defineMutation({ access }).input(schemas.idInput).output(contentRestoreResultDto),
    unpublish: defineMutation({ access }).input(schemas.idInput).output(schemas.unpublishOutput),
    listRevisions: defineQuery({ access }).input(schemas.idInput).output(schemas.listRevisionsOutput),
  }
}
