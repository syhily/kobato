import {
  resourceBinaryOkSchema,
  resourceNotModifiedSchema,
  resourceRedirectSchema,
} from '@kobato/api/contracts/primitives'
import z from 'zod'

export const avatarFindInputSchema = z.object({ email: z.email() })
export const avatarFindOutputSchema = z.object({ avatar: z.string().trim() })

export type FindAvatarInput = z.input<typeof avatarFindInputSchema>

export type FindAvatarOutput = z.output<typeof avatarFindOutputSchema>

export const avatarImageInputSchema = z.object({
  hash: z.string().trim().max(2000),
  size: z.string().trim().optional(),
  ifNoneMatch: z.string().trim().optional(),
})
export type AvatarImageInput = z.input<typeof avatarImageInputSchema>

export const avatarImageOutputSchema = z.union([
  resourceRedirectSchema,
  resourceNotModifiedSchema,
  resourceBinaryOkSchema,
])
export type AvatarImageOutput = z.output<typeof avatarImageOutputSchema>
