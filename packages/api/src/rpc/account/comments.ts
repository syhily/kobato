import {
  commentsMyCountsOutputSchema,
  commentsResolveEntityInputSchema,
  commentsResolveEntityOutputSchema,
  commentLoadMineInputSchema,
  commentLoadMineOutputSchema,
  commentSearchMineEntitiesInputSchema,
  commentSearchMineEntitiesOutputSchema,
} from '@kobato/api/contracts/account/comments'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const commentsAuthedContract = {
  loadMine: defineQuery().input(commentLoadMineInputSchema).output(commentLoadMineOutputSchema),
  searchMineEntities: defineQuery()
    .input(commentSearchMineEntitiesInputSchema)
    .output(commentSearchMineEntitiesOutputSchema),
  myCounts: defineQuery().output(commentsMyCountsOutputSchema),
  resolveEntity: defineQuery().input(commentsResolveEntityInputSchema).output(commentsResolveEntityOutputSchema),
}
