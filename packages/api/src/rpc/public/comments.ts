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
  replyComment: defineMutation({ access: 'public' }).input(commentReplySchema).output(replyCommentOutputSchema),
  loadComments: defineQuery({ access: 'public', publicRead: true })
    .input(commentListInputSchema)
    .output(commentListOutputSchema),
  edit: defineMutation({ access: 'public' }).input(commentEditInputSchema).output(ownCommentMutationDto),
  preview: defineMutation({ access: 'public' }).input(commentPreviewInputSchema).output(commentPreviewOutputSchema),
  revokeToken: defineMutation({ access: 'public' })
    .input(commentRevokeTokenInputSchema)
    .output(commentRevokeTokenOutputSchema),
  myComments: defineQuery({ access: 'public' }).input(commentMyCommentsInputSchema).output(myCommentsOutputSchema),
}
