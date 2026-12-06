import {
  idString,
  isoDateTime,
  nullableIdString,
  nullableIsoDateTime,
  nullishIsoDateTime,
  successDto,
} from '@kobato/api/contracts/primitives'
import { HONEYPOT_INVALID_MESSAGE, HONEYPOT_MAX_LENGTH } from '@kobato/api/contracts/public/honeypot'
import { optionalHttpUrlOrEmptyStringSchema } from '@kobato/api/floor/utils/url-schema'
import { nullableVerbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const COMMENT_BODY_MAX_CHARS = 40_000
// oxlint-disable-next-line zod/prefer-string-schema-with-trim -- multi-line Markdown body: whitespace is significant
export const commentBodySchema = z.string().max(COMMENT_BODY_MAX_CHARS)

export const commentBaseDto = z.object({
  id: idString,
  createAt: isoDateTime,
  updatedAt: isoDateTime,
  deleteAt: nullableIsoDateTime,
  deleteRequestedAt: nullishIsoDateTime,
  body: commentBodySchema,
  content: nullableVerbatimStringSchema,
  type: z.enum(['post', 'page']).nullable(),
  ownerId: nullableIdString,
  userId: idString,
  isVerified: z.boolean().nullable(),
  rid: z.int().nonnegative(),
  isCollapsed: z.boolean().nullable(),
  isPending: z.boolean().nullable(),
  isPinned: z.boolean().nullable(),
  voteUp: z.number().nullable(),
  voteDown: z.number().nullable(),
  rootId: nullableIdString,
  name: z.string().trim(),
  emailVerified: z.boolean(),
  link: z.string().trim().nullable(),
  badgeName: z.string().trim().nullable(),
  badgeColor: z.string().trim().nullable(),
  badgeTextColor: z.string().trim().nullable(),
})

export const commentItemDto = commentBaseDto.extend({
  get children() {
    return z.array(commentItemDto).optional()
  },
  childrenTruncated: z.boolean().optional(),
  childrenTotal: z.int().nonnegative().optional(),
})
export type CommentItemWire = z.output<typeof commentItemDto>

export const ownCommentMutationDto = z.object({ comment: commentItemDto })
export type OwnCommentMutationOutput = z.output<typeof ownCommentMutationDto>

export const commentUpdateOwnInputSchema = z.object({ commentId: z.string().trim(), body: commentBodySchema })
export type CommentUpdateOwnInput = z.input<typeof commentUpdateOwnInputSchema>
export const commentIdInputSchema = z.object({ commentId: z.string().trim() })
export type CommentIdInput = z.output<typeof commentIdInputSchema>

export const commentReplySchema = z
  .object({
    page_key: z.string().trim(),
    name: z.string().trim().max(100),
    email: z.email(),
    link: optionalHttpUrlOrEmptyStringSchema,
    body: commentBodySchema,
    rid: z.number().optional(),
    subtitle: z.string().trim().max(HONEYPOT_MAX_LENGTH).default(''),
  })
  .superRefine((value, ctx) => {
    if (value.subtitle.trim().length > 0) {
      ctx.addIssue({ code: 'custom', message: HONEYPOT_INVALID_MESSAGE, path: ['subtitle'] })
    }
  })

export const commentRidSchema = z.object({
  rid: z
    .string()
    .trim()
    .regex(/^\d+$/, { message: 'comments.error.idInvalid' as const }),
})

export const commentEditInputSchema = commentRidSchema.extend({ body: commentBodySchema })

export const commentListInputSchema = z.object({ page_key: z.string().trim(), offset: z.number() })
export const commentListOutputSchema = z.object({ comments: z.array(commentItemDto), next: z.boolean() })
export const replyCommentOutputSchema = z.object({ comment: commentItemDto })
export const commentGetRawOutputSchema = z.object({ body: commentBodySchema })

export const commentPreviewInputSchema = z.object({ body: commentBodySchema })
export type CommentPreviewInput = z.input<typeof commentPreviewInputSchema>
export const commentPreviewOutputSchema = z.object({ content: z.string().trim() })
export type CommentPreviewOutput = z.output<typeof commentPreviewOutputSchema>

export const commentRevokeTokenInputSchema = z.object({ rid: z.string().trim() })
export const commentRevokeTokenOutputSchema = successDto
export const commentMyCommentsInputSchema = z.object({ page_key: z.string().trim() })
export const myCommentsOutputSchema = z.object({
  comments: z.array(commentItemDto),
  expiresAt: z.record(z.string(), z.number()),
})

export interface CommentEntityRef {
  type: 'post' | 'page'
  ownerId: number
}

export function parseCommentEntity(raw: string | null | undefined): CommentEntityRef | null {
  if (!raw) {
    return null
  }

  const idx = raw.indexOf(':')
  if (idx <= 0) {
    return null
  }

  const type = raw.slice(0, idx)
  if (type !== 'post' && type !== 'page') {
    return null
  }

  const rest = raw.slice(idx + 1)
  if (!/^\d+$/.test(rest)) {
    return null
  }

  try {
    return { type, ownerId: Number(rest) }
  } catch {
    return null
  }
}

export function serializeCommentEntity(entity: CommentEntityRef): string {
  return `${entity.type}:${entity.ownerId}`
}

export interface LatestComment {
  title: string
  author: string
  authorLink: string
  permalink: string
}

export interface Comments {
  count: number
  roots_count: number
}

export interface DetailPageComments {
  commentData: Comments | null
  commentItems: CommentItemWire[]
}

export const detailPageCommentsSchema: z.ZodType<DetailPageComments> = z.looseObject({
  commentData: z.union([z.looseObject({ count: z.number(), roots_count: z.number() }), z.null()]),
  commentItems: z.array(commentItemDto),
})

export interface CommentReq {
  page_key: string
  name: string
  email: string
  link?: string
  body: string
  rid?: number
}

export type CommentReplyInput = z.input<typeof commentReplySchema>

export type ReplyCommentInput = CommentReplyInput

export type CommentRidInput = z.output<typeof commentRidSchema>

export type CommentEditInput = z.output<typeof commentEditInputSchema>

export type LoadCommentsInput = z.input<typeof commentListInputSchema>

export type ReplyCommentOutput = z.output<typeof replyCommentOutputSchema>

export type LoadCommentsOutput = z.output<typeof commentListOutputSchema>

export type CommentRawOutput = z.output<typeof commentGetRawOutputSchema>

export type MyCommentsOutput = z.output<typeof myCommentsOutputSchema>

export type RevokeCommentTokenOutput = z.output<typeof commentRevokeTokenOutputSchema>
