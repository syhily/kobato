import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { AVATAR_SOURCES } from '@kobato/api/floor/assets/avatar'
import { isAllowedMirrorUrl } from '@kobato/api/floor/assets/gravatar'
import z from 'zod'

export const commentsValidationMessages = {
  mirrorInvalid: 'admin.settings.comments.error.mirrorInvalid',
  duplicateSource: 'admin.settings.comments.error.duplicateSource',
} as const satisfies Record<string, UiMessageId>

export const commentsSchema = z.object({
  comments: z.object({
    size: z.coerce.number().int().min(1).max(100),
    avatar: z.object({
      mirror: z.url().refine(isAllowedMirrorUrl, commentsValidationMessages.mirrorInvalid),
      sources: z
        .tuple([z.enum(AVATAR_SOURCES)], z.enum(AVATAR_SOURCES))
        .refine((sources) => new Set(sources).size === sources.length, commentsValidationMessages.duplicateSource)
        .default(['qq', 'github', 'gravatar']),
    }),
    githubToken: z.string().trim().max(255).optional(),
    tokenTtlSeconds: z.coerce.number().int().min(60).max(86400).default(1800),
  }),
})

export const commentsDefaults = {
  comments: {
    size: 10,
    avatar: { mirror: 'https://www.gravatar.com/avatar', sources: ['qq', 'github', 'gravatar'] },
    tokenTtlSeconds: 1800,
  },
} as const

export const commentsLoaderShapeSchema = z.object({
  comments: z.object({
    size: z.number(),
    avatar: z.object({
      mirror: z.string().trim(),
      sources: z.array(z.enum(AVATAR_SOURCES)),
    }),
    githubTokenMask: z.string().trim().nullable(),
    tokenTtlSeconds: z.number(),
  }),
})

export type CommentsLoaderShape = z.output<typeof commentsLoaderShapeSchema>

export const commentsSection = {
  scope: 'blog.comments',
  key: 'comments',
  schema: commentsSchema,
  adminSchema: commentsLoaderShapeSchema,
  defaults: commentsDefaults,
} as const
