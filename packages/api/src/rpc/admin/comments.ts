import {
  adminCommentsPendingCountOutputSchema,
  adminAvatarMirrorProbeOutputDto,
  adminCommentApproveDeletionInput,
  adminCommentApproveDeletionOutputDto,
  adminCommentEditInput,
  adminCommentFilterAutocompleteInput,
  adminCommentIdInput,
  adminCommentSearchAuthorsOutputDto,
  adminCommentSearchPagesOutputDto,
  adminCommentsLoadAllInput,
  adminCommentsLoadAllOutputDto,
  adminCommentsPendingDashboardInput,
  adminPendingDashboardDto,
} from '@kobato/api/contracts/admin/comments'
import { voidOutput } from '@kobato/api/contracts/primitives'
import {
  commentGetRawOutputSchema,
  commentRidSchema,
  ownCommentMutationDto,
} from '@kobato/api/contracts/public/comments'
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminCommentsContract = {
  approve: defineMutation({ access: 'admin' })
    .input(adminCommentIdInput)
    .output(voidOutput)
    .meta(
      auditMeta(adminCommentIdInput, voidOutput, {
        resourceType: 'comment',
        action: 'comment_approved',
        resourceId: (input) => input.commentId,
      }),
    ),
  delete: defineMutation({ access: 'admin' })
    .input(adminCommentIdInput)
    .output(voidOutput)
    .meta(
      auditMeta(adminCommentIdInput, voidOutput, {
        resourceType: 'comment',
        action: 'comment_deleted',
        resourceId: (input) => input.commentId,
      }),
    ),
  edit: defineMutation({ access: 'admin' })
    .input(adminCommentEditInput)
    .output(ownCommentMutationDto)
    .meta(
      auditMeta(adminCommentEditInput, ownCommentMutationDto, {
        resourceType: 'comment',
        action: 'comment_updated',
        resourceId: (input) => input.commentId,
      }),
    ),
  getRaw: defineQuery({ access: 'admin' }).input(commentRidSchema).output(commentGetRawOutputSchema),
  loadAll: defineQuery({ access: 'admin' }).input(adminCommentsLoadAllInput).output(adminCommentsLoadAllOutputDto),
  searchPages: defineQuery({ access: 'admin' })
    .input(adminCommentFilterAutocompleteInput)
    .output(adminCommentSearchPagesOutputDto),
  searchAuthors: defineQuery({ access: 'admin' })
    .input(adminCommentFilterAutocompleteInput)
    .output(adminCommentSearchAuthorsOutputDto),
  approveCommentDeletion: defineMutation({ access: 'admin' })
    .input(adminCommentApproveDeletionInput)
    .output(adminCommentApproveDeletionOutputDto)
    .meta(
      auditMeta(adminCommentApproveDeletionInput, adminCommentApproveDeletionOutputDto, {
        resourceType: 'comment',
        action: (input) => (input.approve ? 'comment_delete_request_approved' : 'comment_delete_request_rejected'),
        resourceId: (input) => input.commentId,
      }),
    ),
  listPendingDashboard: defineQuery({ access: 'admin' })
    .input(adminCommentsPendingDashboardInput)
    .output(adminPendingDashboardDto),
  pendingCount: defineQuery({ access: 'admin' }).output(adminCommentsPendingCountOutputSchema),
  probeAvatarMirrors: defineQuery({ access: 'admin' }).output(adminAvatarMirrorProbeOutputDto),
}
