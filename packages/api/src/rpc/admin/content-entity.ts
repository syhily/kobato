import type { AnySchema } from '@orpc/contract'

import { contentRestoreResultDto } from '@kobato/api/contracts/admin/content-entity'
import { voidOutput } from '@kobato/api/contracts/primitives'
import { defineProcedure } from '@kobato/api/rpc/define-procedure'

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
  const TBase extends string,
  TIdInput extends AnySchema,
  TUnpublishOutput extends AnySchema,
  TListRevisionsOutput extends AnySchema,
>(basePath: `/${TBase}`, schemas: ContentEntityVerbSchemas<TIdInput, TUnpublishOutput, TListRevisionsOutput>) {
  return {
    delete: defineProcedure({ method: 'POST', path: `${basePath}/remove` })
      .input(schemas.idInput)
      .output(voidOutput),
    restore: defineProcedure({ method: 'POST', path: `${basePath}/restore` })
      .input(schemas.idInput)
      .output(contentRestoreResultDto),
    unpublish: defineProcedure({ method: 'POST', path: `${basePath}/unpublish` })
      .input(schemas.idInput)
      .output(schemas.unpublishOutput),
    listRevisions: defineProcedure({ method: 'GET', path: `${basePath}/list-revisions` })
      .input(schemas.idInput)
      .output(schemas.listRevisionsOutput),
  }
}
