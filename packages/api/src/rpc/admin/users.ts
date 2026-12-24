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
import { auditMeta } from '@kobato/api/rpc/audit-meta'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminUsersContract = {
  count: defineQuery({ access: 'admin' }).output(adminUsersCountOutputSchema),
  passkeyFlag: defineQuery({ access: 'admin' }).output(adminUsersPasskeyFlagOutputSchema),
  list: defineQuery({ access: 'admin' }).input(adminUsersListInput).output(adminUsersListOutputDto),
  get: defineQuery({ access: 'admin' }).input(adminUserIdInput).output(adminUserEnvelopeDto),
  update: defineMutation({ access: 'admin' })
    .input(adminUserUpdateInput)
    .output(successDto)
    .meta(
      auditMeta(adminUserUpdateInput, successDto, {
        resourceType: 'user',
        action: 'user_updated',
        resourceId: (input) => input.id,
        details: (input) => ({ fields: Object.keys(input).filter((key) => key !== 'id') }),
      }),
    ),
  softDelete: defineMutation({ access: 'admin' }).input(adminUserIdInput).output(voidOutput),
  restore: defineMutation({ access: 'admin' })
    .input(adminUserIdInput)
    .output(successDto)
    .meta(
      auditMeta(adminUserIdInput, successDto, {
        resourceType: 'user',
        action: 'user_restored',
        resourceId: (input) => input.id,
      }),
    ),
  mute: defineMutation({ access: 'admin' })
    .input(adminUserMuteInput)
    .output(adminUserEnvelopeDto)
    .meta(
      auditMeta(adminUserMuteInput, adminUserEnvelopeDto, {
        resourceType: 'user',
        action: (input) => (input.muted ? 'user_muted' : 'user_unmuted'),
        resourceId: (input) => input.id,
      }),
    ),
  updateRole: defineMutation({ access: 'admin' }).input(adminUserUpdateRoleInput).output(adminUserUpdateRoleOutputDto),
  inviteAuthor: defineMutation({ access: 'admin' }).input(adminUserInviteAuthorInput).output(successDto),
  sendPasswordReset: defineMutation({ access: 'admin' }).input(adminUserSendPasswordResetInput).output(successDto),
  clearPasskeys: defineMutation({ access: 'admin' })
    .input(adminUserClearPasskeysInput)
    .output(adminUserEnvelopeDto)
    .meta(
      auditMeta(adminUserClearPasskeysInput, adminUserEnvelopeDto, {
        resourceType: 'user',
        action: 'passkeys_cleared',
        resourceId: (input) => input.id,
      }),
    ),
  listSessions: defineQuery({ access: 'admin' }).output(adminUsersListSessionsOutputSchema),
  revokeSession: defineMutation({ access: 'admin' }).input(adminRevokeSessionInput).output(adminRevokeSessionOutputDto),
  revokeAllSessions: defineMutation({ access: 'admin' }).input(adminUserIdParamInput).output(successDto),
  bulkApproveComments: defineMutation({ access: 'admin' })
    .input(adminUserIdParamInput)
    .output(adminBulkApproveCommentsOutputDto),
  bulkDeleteComments: defineMutation({ access: 'admin' })
    .input(adminUserIdParamInput)
    .output(adminBulkDeleteCommentsOutputDto),
}
