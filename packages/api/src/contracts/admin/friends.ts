import { idString, isoDateTime } from '@kobato/api/contracts/primitives'
import { friendPosterStoragePath, friendPosterStoragePathFromUrl } from '@kobato/api/floor/assets/images'
import z from 'zod'

export const adminFriendDto = z.object({
  id: idString,
  website: z.string().trim(),
  description: z.string().trim().nullable(),
  homepage: z.string().trim(),
  poster: z.string().trim(),
  rssUrl: z.string().trim().nullable(),
  visible: z.boolean(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})
export type AdminFriendDto = z.output<typeof adminFriendDto>

const optionalDescription = z
  .string()
  .trim()
  .max(999)
  .nullish()
  .transform((value) => (value === null || value === undefined || value === '' ? undefined : value))

export const listFriendsSchema = z.object({
  q: z.string().trim().max(100).optional(),
  includeHidden: z.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')]).default(false),
  visible: z.boolean().optional(),
  offset: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type ListFriendsInput = z.output<typeof listFriendsSchema>

export const friendIdSchema = z.object({
  id: z.string().trim().min(1),
})
export type FriendIdInput = z.output<typeof friendIdSchema>

export const upsertFriendSchema = z
  .object({
    id: z.string().trim().min(1).optional(),
    website: z.string().trim().min(1).max(80),
    description: optionalDescription,
    homepage: z.url().max(500),
    poster: z.string().trim().min(1).max(500),
    rssUrl: z
      .union([z.url().max(500), z.literal(''), z.null()])
      .optional()
      .transform((value) => (value === null || value === undefined || value === '' ? undefined : value)),
    visible: z.boolean().default(true),
  })
  .superRefine((input, context) => {
    const expected = friendPosterStoragePath(input.homepage)
    if (expected !== null && friendPosterStoragePathFromUrl(input.poster) !== expected) {
      context.addIssue({
        code: 'custom',
        message: 'friends.error.posterUploadRequired',
        path: ['poster'],
      })
    }
  })
export type UpsertFriendInput = z.output<typeof upsertFriendSchema>

export const adminFriendsListOutputDto = z.object({
  friends: z.array(adminFriendDto),
  total: z.number(),
  hasMore: z.boolean(),
})
export type AdminFriendsListOutput = z.output<typeof adminFriendsListOutputDto>

export const adminFriendUpsertOutputDto = z.object({ friend: adminFriendDto })
export type AdminFriendUpsertOutput = z.output<typeof adminFriendUpsertOutputDto>
