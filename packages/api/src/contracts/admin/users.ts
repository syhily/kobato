import { accountSessionDto, loginMethodSchema } from '@kobato/api/contracts/account/self'
import {
  idString,
  isoDateTime,
  nullableIsoDateTime,
  roleSchema,
  pagedListTotalShape,
} from '@kobato/api/contracts/primitives'
import { optionalHttpUrlSchema } from '@kobato/api/floor/utils/url-schema'
import z from 'zod'

const adminUserDto = z.object({
  id: idString,
  name: z.string().trim(),
  email: z.string().trim(),
  link: z.string().trim().nullable(),
  badgeName: z.string().trim().nullable(),
  badgeColor: z.string().trim().nullable(),
  badgeTextColor: z.string().trim().nullable(),
  role: z.nullable(roleSchema),
  isMuted: z.boolean(),
  emailVerified: z.boolean(),
  createdAt: isoDateTime,
  deletedAt: nullableIsoDateTime,
  commentCount: z.int().nonnegative(),
  pendingCount: z.int().nonnegative(),
  lastCommentAt: nullableIsoDateTime,
  passkeyCount: z.int().nonnegative(),
  loginMethod: loginMethodSchema,
})
export type AdminUserDto = z.output<typeof adminUserDto>

export const adminUserIdInput = z.object({ id: z.string().trim().min(1) })

export const adminUsersListInput = z.object({
  offset: z.int().min(0).default(0),
  limit: z.int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  role: z.enum(['all', 'admin', 'author', 'visitor', 'normal']).default('all'),
  includeDeleted: z.boolean().default(false),
  hasPosts: z.boolean().default(false),
  hasPages: z.boolean().default(false),
  sortBy: z.enum(['recent', 'commentCount']).default('recent'),
})

export const adminUsersListOutputDto = z.object({
  users: z.array(adminUserDto),
  ...pagedListTotalShape,
})

export const adminUserMuteInput = z.object({ id: z.string().trim().min(1), muted: z.boolean() })

export const adminUserEnvelopeDto = z.object({ user: adminUserDto })

export const adminUserUpdateRoleInput = z.object({
  id: z.string().trim().min(1),
  role: z.nullable(roleSchema),
})

export const adminUserUpdateRoleOutputDto = z.object({ user: adminUserDto.nullable() })

export const adminUserInviteAuthorInput = z.object({ email: z.email().min(1), name: z.string().trim().min(1).max(100) })

export const adminUserSendPasswordResetInput = z.object({ email: z.email().min(1) })

export const adminUserClearPasskeysInput = z.object({ id: z.string().trim().min(1) })

export const adminUserIdParamInput = z.object({ userId: z.string().trim().min(1) })

export const adminRevokeSessionInput = z.object({ sessionId: z.string().trim().min(1) })

export const adminRevokeSessionOutputDto = z.object({ success: z.boolean(), currentSession: z.boolean() })

export const adminBulkApproveCommentsOutputDto = z.object({ approved: z.number() })

export const adminBulkDeleteCommentsOutputDto = z.object({ deleted: z.number() })

const adminSessionDto = z.object({
  ...accountSessionDto.shape,
  userName: z.string().trim(),
  userEmail: z.string().trim(),
  userRole: z.nullable(roleSchema),
})

export const adminUsersCountOutputSchema = z.int().nonnegative()

export const adminUsersListSessionsOutputSchema = z.array(adminSessionDto)

export const adminUsersPasskeyFlagOutputSchema = z.boolean()

export const adminUserUpdateInput = z.object({
  id: idString,
  name: z.string().trim().min(1).optional(),
  email: z.email().optional(),
  link: z.union([optionalHttpUrlSchema, z.null()]).optional(),
  badgeName: z.union([z.string().trim(), z.null()]).optional(),
  badgeColor: z.union([z.string().trim(), z.null()]).optional(),
  badgeTextColor: z.union([z.string().trim(), z.null()]).optional(),
})
export type AdminUserUpdateInput = z.output<typeof adminUserUpdateInput>

export interface AdminSessionItem {
  sid: string
  userId: string
  userName: string
  userEmail: string
  userRole: 'admin' | 'author' | 'visitor' | null
  label: string
  ip: string
  loginAtIso: string
  lastActiveAtIso: string
  expiresAtIso: string
  isCurrent: boolean
}
