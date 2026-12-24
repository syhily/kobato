import {
  commentEditInputSchema,
  commentGetRawOutputSchema,
  commentIdInputSchema,
  commentListInputSchema,
  commentListOutputSchema,
  commentMyCommentsInputSchema,
  commentPreviewInputSchema,
  commentPreviewOutputSchema,
  commentReplySchema,
  commentRevokeTokenInputSchema,
  commentRevokeTokenOutputSchema,
  commentRidSchema,
  commentUpdateOwnInputSchema,
  myCommentsOutputSchema,
  ownCommentMutationDto,
  replyCommentOutputSchema,
} from '@kobato/api/contracts/public/comments'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const commentsPublicContract = {
  replyComment: defineMutation().input(commentReplySchema).output(replyCommentOutputSchema),
  loadComments: defineQuery({ publicRead: true }).input(commentListInputSchema).output(commentListOutputSchema),
  getRaw: defineQuery().input(commentRidSchema).output(commentGetRawOutputSchema),
  edit: defineMutation().input(commentEditInputSchema).output(ownCommentMutationDto),
  preview: defineMutation().input(commentPreviewInputSchema).output(commentPreviewOutputSchema),
}

export const commentsOwnContract = {
  updateOwn: defineMutation().input(commentUpdateOwnInputSchema).output(ownCommentMutationDto),
  requestDeleteOwn: defineMutation().input(commentIdInputSchema).output(ownCommentMutationDto),
  cancelDeleteOwn: defineMutation().input(commentIdInputSchema).output(ownCommentMutationDto),
}

export const commentsTokenContract = {
  revokeToken: defineMutation().input(commentRevokeTokenInputSchema).output(commentRevokeTokenOutputSchema),
  myComments: defineQuery().input(commentMyCommentsInputSchema).output(myCommentsOutputSchema),
}

export const commentsContract = {
  ...commentsPublicContract,
  ...commentsOwnContract,
  ...commentsTokenContract,
}
