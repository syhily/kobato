import {
  commentsMyCountsOutputSchema,
  commentsResolveEntityInputSchema,
  commentsResolveEntityOutputSchema,
  commentLoadMineInputSchema,
  commentLoadMineOutputSchema,
  commentSearchMineEntitiesInputSchema,
  commentSearchMineEntitiesOutputSchema,
} from '@kobato/api/contracts/account/comments'
import {
  commentIdInputSchema,
  commentUpdateOwnInputSchema,
  ownCommentMutationDto,
} from '@kobato/api/contracts/public/comments'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const commentsAuthedContract = {
  loadMine: defineQuery().input(commentLoadMineInputSchema).output(commentLoadMineOutputSchema),
  searchMineEntities: defineQuery()
    .input(commentSearchMineEntitiesInputSchema)
    .output(commentSearchMineEntitiesOutputSchema),
  myCounts: defineQuery().output(commentsMyCountsOutputSchema),
  resolveEntity: defineQuery().input(commentsResolveEntityInputSchema).output(commentsResolveEntityOutputSchema),
  updateOwn: defineMutation({ access: 'authenticated' })
    .input(commentUpdateOwnInputSchema)
    .output(ownCommentMutationDto),
  requestDeleteOwn: defineMutation({ access: 'authenticated' })
    .input(commentIdInputSchema)
    .output(ownCommentMutationDto),
  cancelDeleteOwn: defineMutation({ access: 'authenticated' })
    .input(commentIdInputSchema)
    .output(ownCommentMutationDto),
}
