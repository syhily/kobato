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
} from '../../contracts/admin/comments'
import { voidOutput } from '../../contracts/primitives'
import { ownCommentMutationDto } from '../../contracts/public/comments'
import { defineMutation, defineQuery } from '../define-procedure'

export const adminCommentsContract = {
  approve: defineMutation().input(adminCommentIdInput).output(voidOutput),
  delete: defineMutation().input(adminCommentIdInput).output(voidOutput),
  edit: defineMutation().input(adminCommentEditInput).output(ownCommentMutationDto),
  loadAll: defineQuery().input(adminCommentsLoadAllInput).output(adminCommentsLoadAllOutputDto),
  searchPages: defineQuery().input(adminCommentFilterAutocompleteInput).output(adminCommentSearchPagesOutputDto),
  searchAuthors: defineQuery().input(adminCommentFilterAutocompleteInput).output(adminCommentSearchAuthorsOutputDto),
  approveCommentDeletion: defineMutation()
    .input(adminCommentApproveDeletionInput)
    .output(adminCommentApproveDeletionOutputDto),
  listPendingDashboard: defineQuery().input(adminCommentsPendingDashboardInput).output(adminPendingDashboardDto),
  pendingCount: defineQuery().output(adminCommentsPendingCountOutputSchema),
  probeAvatarMirrors: defineQuery().output(adminAvatarMirrorProbeOutputDto),
}
