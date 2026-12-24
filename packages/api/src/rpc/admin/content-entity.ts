import type { AnySchema } from '@orpc/contract'

import { contentRestoreResultDto } from '../../contracts/admin/content-entity'
import { voidOutput } from '../../contracts/primitives'
import { defineMutation, defineQuery } from '../define-procedure'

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
>(schemas: ContentEntityVerbSchemas<TIdInput, TUnpublishOutput, TListRevisionsOutput>) {
  return {
    delete: defineMutation().input(schemas.idInput).output(voidOutput),
    restore: defineMutation().input(schemas.idInput).output(contentRestoreResultDto),
    unpublish: defineMutation().input(schemas.idInput).output(schemas.unpublishOutput),
    listRevisions: defineQuery().input(schemas.idInput).output(schemas.listRevisionsOutput),
  }
}
