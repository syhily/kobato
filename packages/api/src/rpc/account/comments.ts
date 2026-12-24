import {
  commentsMyCountsOutputSchema,
  commentsResolveEntityInputSchema,
  commentsResolveEntityOutputSchema,
  commentLoadMineInputSchema,
  commentLoadMineOutputSchema,
  commentSearchMineEntitiesInputSchema,
  commentSearchMineEntitiesOutputSchema,
} from '../../contracts/account/comments'
import { defineQuery } from '../define-procedure'

export const commentsAuthedContract = {
  loadMine: defineQuery().input(commentLoadMineInputSchema).output(commentLoadMineOutputSchema),
  searchMineEntities: defineQuery()
    .input(commentSearchMineEntitiesInputSchema)
    .output(commentSearchMineEntitiesOutputSchema),
  myCounts: defineQuery().output(commentsMyCountsOutputSchema),
  resolveEntity: defineQuery().input(commentsResolveEntityInputSchema).output(commentsResolveEntityOutputSchema),
}
