import {
  autocompleteLimitInputSchema,
  limitInputSchema,
  offsetInputSchema,
  requiredLimitInputSchema,
  requiredOffsetInputSchema,
  idString,
  isoDateTime,
  nullableIsoDateTime,
} from '@kobato/api/contracts/primitives'
import { commentBaseDto, commentBodySchema } from '@kobato/api/contracts/public/comments'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

const adminPendingItemDto = z.object({
  id: idString,
  kind: z.enum(['approval', 'deletion']),
  authorName: z.string().trim(),
  authorLink: z.string().trim().nullable(),
  excerpt: verbatimStringSchema,
  createdAtIso: isoDateTime,
  deleteRequestedAtIso: nullableIsoDateTime,
  pageTitle: z.string().trim().nullable(),
  pagePermalink: z.string().trim().nullable(),
})
export type AdminPendingItemDto = z.output<typeof adminPendingItemDto>

export const adminPendingDashboardDto = z.object({
  items: z.array(adminPendingItemDto),
  total: z.int().nonnegative(),
  hasMore: z.boolean(),
  counts: z.object({
    all: z.int().nonnegative(),
    approval: z.int().nonnegative(),
    deletion: z.int().nonnegative(),
  }),
})
export type AdminPendingDashboardDto = z.output<typeof adminPendingDashboardDto>

const adminCommentBaseDto = z.object({
  ...commentBaseDto.shape,
  ua: z.string().trim().nullable(),
  ip: z.string().trim().nullable(),
  email: z.string().trim(),
})

const adminCommentDto = adminCommentBaseDto.extend({
  pageTitle: z.string().trim().nullable(),
  pagePublicId: z.string().trim().nullable(),
  pageCover: z.string().trim().nullable(),
  pagePermalink: z.string().trim().nullable(),
})
export type AdminCommentWire = z.output<typeof adminCommentDto>

export type AdminPendingKind = 'all' | 'approval' | 'deletion'

export const adminCommentIdInput = z.object({ commentId: z.string().trim() })
export type AdminCommentIdInput = z.output<typeof adminCommentIdInput>

export const adminCommentEditInput = z.object({ commentId: z.string().trim(), body: commentBodySchema })
export type AdminCommentEditInput = z.output<typeof adminCommentEditInput>

export const ADMIN_COMMENT_STATUSES = ['all', 'pending', 'approved', 'deleteRequested'] as const
export type AdminCommentStatus = (typeof ADMIN_COMMENT_STATUSES)[number]

export const COMMENT_TEXT_MATCHES = ['contains', 'does-not-contain'] as const
export type CommentTextMatch = (typeof COMMENT_TEXT_MATCHES)[number]

export const adminCommentsLoadAllInput = z.object({
  offset: requiredOffsetInputSchema,
  limit: requiredLimitInputSchema,
  pageKey: z.string().trim().optional(),
  userId: z.string().trim().optional(),
  status: z.enum(ADMIN_COMMENT_STATUSES).optional(),
  q: z.string().trim().max(200).optional(),
  match: z.enum(COMMENT_TEXT_MATCHES).optional(),
  createdAfter: z.iso.datetime().optional(),
  createdBefore: z.iso.datetime().optional(),
})
export type AdminCommentsLoadAllInput = z.output<typeof adminCommentsLoadAllInput>

export const adminCommentsLoadAllOutputDto = z.object({
  comments: z.array(adminCommentDto),
  total: z.int(),
  hasMore: z.boolean(),
  statusCounts: z.object({
    all: z.int(),
    pending: z.int(),
    approved: z.int(),
    deleteRequested: z.int(),
  }),
})
export type AdminCommentsLoadAllOutput = z.output<typeof adminCommentsLoadAllOutputDto>

export const adminCommentFilterAutocompleteInput = z.object({
  q: z.string().trim().max(100).optional(),
  limit: autocompleteLimitInputSchema,
  ids: z.string().trim().max(400).optional(),
  key: z.string().trim().max(2048).optional(),
})
export type AdminCommentFilterAutocompleteInput = z.output<typeof adminCommentFilterAutocompleteInput>

export const adminCommentSearchPagesOutputDto = z.object({
  pages: z.array(z.object({ key: z.string().trim(), title: z.string().trim().nullable() })),
})
export type AdminCommentSearchPagesOutput = z.output<typeof adminCommentSearchPagesOutputDto>

export const adminCommentSearchAuthorsOutputDto = z.object({
  authors: z.array(z.object({ id: z.string().trim(), name: z.string().trim() })),
})
export type AdminCommentSearchAuthorsOutput = z.output<typeof adminCommentSearchAuthorsOutputDto>

export const adminCommentApproveDeletionInput = z.object({ commentId: z.string().trim(), approve: z.boolean() })
export type AdminCommentApproveDeletionInput = z.output<typeof adminCommentApproveDeletionInput>

export const adminCommentApproveDeletionOutputDto = z.object({ success: z.boolean() })
export type AdminCommentApproveDeletionOutput = z.output<typeof adminCommentApproveDeletionOutputDto>

export const adminCommentsPendingDashboardInput = z.object({
  kind: z.enum(['all', 'approval', 'deletion']).default('all'),
  offset: offsetInputSchema,
  limit: limitInputSchema,
})
export type AdminCommentsPendingDashboardInput = z.output<typeof adminCommentsPendingDashboardInput>

export const adminAvatarMirrorProbeOutputDto = z.object({
  results: z.array(z.object({ url: z.string().trim(), reachable: z.boolean(), latencyMs: z.number() })),
})
export type AdminAvatarMirrorProbeOutput = z.output<typeof adminAvatarMirrorProbeOutputDto>

export const adminCommentsPendingCountOutputSchema = z.object({
  all: z.int().nonnegative(),
})
