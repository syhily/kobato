import {
  adminUserUpdateInput,
  adminUsersCountOutputSchema,
  adminUsersListSessionsOutputSchema,
  adminUsersPasskeyFlagOutputSchema,
  adminBulkApproveCommentsOutputDto,
  adminBulkDeleteCommentsOutputDto,
  adminRevokeSessionInput,
  adminRevokeSessionOutputDto,
  adminUserClearPasskeysInput,
  adminUserEnvelopeDto,
  adminUserIdInput,
  adminUserIdParamInput,
  adminUserInviteAuthorInput,
  adminUserMuteInput,
  adminUserSendPasswordResetInput,
  adminUserUpdateRoleInput,
  adminUserUpdateRoleOutputDto,
  adminUsersListInput,
  adminUsersListOutputDto,
} from '@kobato/api/contracts/admin/users'
import { successDto, voidOutput } from '@kobato/api/contracts/primitives'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminUsersCrudContract = {
  count: defineQuery().output(adminUsersCountOutputSchema),
  passkeyFlag: defineQuery().output(adminUsersPasskeyFlagOutputSchema),
  list: defineQuery().input(adminUsersListInput).output(adminUsersListOutputDto),
  get: defineQuery().input(adminUserIdInput).output(adminUserEnvelopeDto),
  update: defineMutation().input(adminUserUpdateInput).output(successDto),
  softDelete: defineMutation().input(adminUserIdInput).output(voidOutput),
  restore: defineMutation().input(adminUserIdInput).output(successDto),
}

export const adminUsersAdminContract = {
  mute: defineMutation().input(adminUserMuteInput).output(adminUserEnvelopeDto),
  updateRole: defineMutation().input(adminUserUpdateRoleInput).output(adminUserUpdateRoleOutputDto),
  inviteAuthor: defineMutation().input(adminUserInviteAuthorInput).output(successDto),
  sendPasswordReset: defineMutation().input(adminUserSendPasswordResetInput).output(successDto),
  clearPasskeys: defineMutation().input(adminUserClearPasskeysInput).output(adminUserEnvelopeDto),
}

export const adminUsersSessionsContract = {
  listSessions: defineQuery().output(adminUsersListSessionsOutputSchema),
  revokeSession: defineMutation().input(adminRevokeSessionInput).output(adminRevokeSessionOutputDto),
  revokeAllSessions: defineMutation().input(adminUserIdParamInput).output(successDto),
  bulkApproveComments: defineMutation().input(adminUserIdParamInput).output(adminBulkApproveCommentsOutputDto),
  bulkDeleteComments: defineMutation().input(adminUserIdParamInput).output(adminBulkDeleteCommentsOutputDto),
}

export const adminUsersContract = {
  ...adminUsersCrudContract,
  ...adminUsersAdminContract,
  ...adminUsersSessionsContract,
}
