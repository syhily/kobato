import {
  commentEditInputSchema,
  commentListInputSchema,
  commentListOutputSchema,
  commentMyCommentsInputSchema,
  commentPreviewInputSchema,
  commentPreviewOutputSchema,
  commentReplySchema,
  commentRevokeTokenInputSchema,
  commentRevokeTokenOutputSchema,
  myCommentsOutputSchema,
  ownCommentMutationDto,
  replyCommentOutputSchema,
} from '@kobato/api/contracts/public/comments'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const commentsContract = {
  replyComment: defineMutation().input(commentReplySchema).output(replyCommentOutputSchema),
  loadComments: defineQuery({ publicRead: true }).input(commentListInputSchema).output(commentListOutputSchema),
  edit: defineMutation().input(commentEditInputSchema).output(ownCommentMutationDto),
  preview: defineMutation().input(commentPreviewInputSchema).output(commentPreviewOutputSchema),
  revokeToken: defineMutation().input(commentRevokeTokenInputSchema).output(commentRevokeTokenOutputSchema),
  myComments: defineQuery().input(commentMyCommentsInputSchema).output(myCommentsOutputSchema),
}
