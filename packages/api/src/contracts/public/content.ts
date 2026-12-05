import type { LatestComment } from '@kobato/api/contracts/public/comments'
import type { ResolvedFonts } from '@kobato/api/floor/assets/fonts'
import type { Role } from '@kobato/api/floor/auth/roles'
import type { ListingPageLoaderData } from '@kobato/api/floor/catalog/listing'
import type {
  ClientTag,
  CommentFormUser,
  DetailPageShell,
  DetailPostShell,
  DraftMarker,
  Friend,
  ListingPostCard,
  SidebarPostLink,
} from '@kobato/api/floor/catalog/model'
import type { KobatoInklingLabelTable } from '@kobato/api/floor/i18n/inkling-labels/en-US'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'

import { detailPageCommentsSchema } from '@kobato/api/contracts/public/comments'
import {
  categorySchema,
  clientTagSchema,
  optionalCommentFormUserSchema,
  detailPageShellSchema,
  detailPostShellSchema,
  friendSchema,
  listingPageLoaderDataSchema,
  listingPageShape,
  listingPostCardSchema,
  listingPostCardWithMetadataSchema,
  sidebarPostLinkSchema,
} from '@kobato/api/floor/catalog/schema'
import { SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { blogSettingsBundleShape } from '@kobato/api/floor/settings/sections/registry'
import { frontendRumBootstrapSchema } from '@kobato/api/floor/settings/telemetry/rum'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const contentRedirectSignalSchema = z.object({
  kind: z.literal('redirect'),
  to: z.string().trim(),
  status: z.union([z.literal(301), z.literal(302)]),
})
export type ContentRedirectSignal = z.output<typeof contentRedirectSignalSchema>

export const contentNotModifiedSignalSchema = z.object({
  kind: z.literal('not-modified'),
  etag: z.string().trim(),
})
export type ContentNotModifiedSignal = z.output<typeof contentNotModifiedSignalSchema>

export type ContentSignal = ContentRedirectSignal | ContentNotModifiedSignal

export function isContentRedirectSignal(value: unknown): value is ContentRedirectSignal {
  return contentRedirectSignalSchema.validate(value)
}

export const contentBootstrapInputSchema = z
  .object({
    scope: z.enum(['public', 'workspace']).default('public'),
  })
  .default({ scope: 'public' })
export type ContentBootstrapInput = z.input<typeof contentBootstrapInputSchema>

const uiMessageCatalogSchema: z.ZodType<Readonly<Record<string, string>>> = z.record(z.string(), verbatimStringSchema)

function isLabelTable(table: Record<string, string>): table is KobatoInklingLabelTable {
  return Object.keys(table).length > 0
}

const inklingLabelTableSchema = z
  .record(z.string(), verbatimStringSchema)
  .refine(isLabelTable, 'malformed inkling label table')

export const contentBootstrapI18nSchema = z.object({
  locale: z.enum(SUPPORTED_LOCALES),
  revision: verbatimStringSchema,
  messages: uiMessageCatalogSchema,
  inklingLabels: inklingLabelTableSchema.optional(),
})
export type ContentBootstrapI18n = z.output<typeof contentBootstrapI18nSchema>

export interface ContentBootstrapUser {
  id: string
  name: string
  email: string
  role: Role
}

const contentBootstrapUserSchema: z.ZodType<ContentBootstrapUser | null> = z
  .looseObject({
    id: verbatimStringSchema,
    name: verbatimStringSchema,
    email: verbatimStringSchema,
    role: z.enum(['admin', 'author', 'visitor']),
  })
  .nullable()

const resolvedFontSchema: z.ZodType<ResolvedFonts['global'][number]> = z.looseObject({
  family: verbatimStringSchema,
  href: verbatimStringSchema,
})

const resolvedFontsSchema: z.ZodType<ResolvedFonts> = z.looseObject({
  global: z.array(resolvedFontSchema),
  post: z.array(resolvedFontSchema),
  code: z.array(resolvedFontSchema),
})

const blogSettingsBundleSchema: z.ZodType<BlogSettingsBundle> = z.object(blogSettingsBundleShape)

export const contentBootstrapOutputSchema = z.object({
  admin: z.boolean(),
  currentUser: contentBootstrapUserSchema,
  blogSettings: z.union([blogSettingsBundleSchema, z.null()]),
  fonts: z.union([resolvedFontsSchema, z.null()]),
  theme: z.enum(['dark', 'light']).nullable(),
  csrfToken: z.string().trim(),
  rum: z.union([frontendRumBootstrapSchema, z.null()]),
  installState: z.enum(['noAdmin', 'installed']),
  i18n: contentBootstrapI18nSchema,
})
export type ContentBootstrapOutput = z.output<typeof contentBootstrapOutputSchema>

export interface HomeSidebarPayload {
  posts: SidebarPostLink[]
  tags: ClientTag[]
  recentComments: LatestComment[]
}

export interface HomeExtra {
  categoryLinks: Record<string, string>
  featurePosts: ListingPostCard[]
  sidebar: HomeSidebarPayload
}

const latestCommentSchema: z.ZodType<LatestComment> = z.looseObject({
  title: verbatimStringSchema,
  author: verbatimStringSchema,
  authorLink: verbatimStringSchema,
  permalink: verbatimStringSchema,
})

const homeSidebarPayloadSchema: z.ZodType<HomeSidebarPayload> = z.looseObject({
  posts: z.array(sidebarPostLinkSchema),
  tags: z.array(clientTagSchema),
  recentComments: z.array(latestCommentSchema),
})

const homeExtraSchema: z.ZodType<HomeExtra> = z.looseObject({
  categoryLinks: z.record(z.string(), verbatimStringSchema),
  featurePosts: z.array(listingPostCardSchema),
  sidebar: homeSidebarPayloadSchema,
})

const homeListingPageLoaderDataSchema: z.ZodType<ListingPageLoaderData<HomeExtra>> = z.looseObject({
  ...listingPageShape,
  extra: homeExtraSchema,
})

export const contentHomeInputSchema = z.object({
  num: z.string().trim().optional(),
  ifNoneMatch: z.string().trim().optional(),
})

export const contentHomeOutputSchema = z.union([
  contentRedirectSignalSchema,
  contentNotModifiedSignalSchema,
  z.object({
    kind: z.literal('ok'),
    etag: z.string().trim(),
    listing: homeListingPageLoaderDataSchema,
  }),
])
export type ContentHomeOutput = z.output<typeof contentHomeOutputSchema>

export const contentPostsListInputSchema = z.object({
  scope: z.object({ type: z.enum(['tag', 'category']), slug: z.string().trim() }),
  num: z.string().trim().optional(),
  ifNoneMatch: z.string().trim().optional(),
})

export const contentPostsListOutputSchema = z.union([
  contentRedirectSignalSchema,
  contentNotModifiedSignalSchema,
  z.object({
    kind: z.literal('ok'),
    etag: z.string().trim(),
    listing: listingPageLoaderDataSchema,
  }),
])
export type ContentPostsListOutput = z.output<typeof contentPostsListOutputSchema>

export interface DetailCriticalPayload {
  commentKey: string
  likes: number
  currentUser?: CommentFormUser
  admin: boolean
  recentComments: LatestComment[]
  commentsFingerprint: string
}

const detailCriticalPayloadSchema: z.ZodType<DetailCriticalPayload> = z.looseObject({
  commentKey: verbatimStringSchema,
  likes: z.number(),
  currentUser: optionalCommentFormUserSchema,
  admin: z.boolean(),
  recentComments: z.array(latestCommentSchema),
  commentsFingerprint: verbatimStringSchema,
})

const draftMarkerSchema: z.ZodType<DraftMarker> = z.enum(['draft', 'unpublished-draft', 'published-draft']).nullable()

export const contentPostBySlugInputSchema = z.object({
  slug: z.string().trim(),
  ifNoneMatch: z.string().trim().optional(),
})

export interface PostDetailPayload {
  post: DetailPostShell
  bodyHtml: string
  visibleTags: ClientTag[]
  sidebarPosts: SidebarPostLink[]
  tags: ClientTag[]
  draftMarker: DraftMarker
  critical: DetailCriticalPayload
}

const postDetailPayloadSchema: z.ZodType<PostDetailPayload> = z.looseObject({
  post: detailPostShellSchema,
  bodyHtml: verbatimStringSchema,
  visibleTags: z.array(clientTagSchema),
  sidebarPosts: z.array(sidebarPostLinkSchema),
  tags: z.array(clientTagSchema),
  draftMarker: draftMarkerSchema,
  critical: detailCriticalPayloadSchema,
})

export const contentPostBySlugOutputSchema = z.union([
  contentRedirectSignalSchema,
  contentNotModifiedSignalSchema,
  z.object({ kind: z.literal('ok'), etag: z.string().trim().nullable(), payload: postDetailPayloadSchema }),
])
export type ContentPostBySlugOutput = z.output<typeof contentPostBySlugOutputSchema>

export const contentPageBySlugInputSchema = z.object({
  slug: z.string().trim(),
  draft: z.boolean().optional(),
  ifNoneMatch: z.string().trim().optional(),
})

export interface PageDetailPayload {
  page: DetailPageShell
  bodyHtml: string
  friends: Friend[]
  showFriends: boolean
  draftMarker: DraftMarker
  critical: DetailCriticalPayload
}

const pageDetailPayloadSchema: z.ZodType<PageDetailPayload> = z.looseObject({
  page: detailPageShellSchema,
  bodyHtml: verbatimStringSchema,
  friends: z.array(friendSchema),
  showFriends: z.boolean(),
  draftMarker: draftMarkerSchema,
  critical: detailCriticalPayloadSchema,
})

export const contentPageBySlugOutputSchema = z.union([
  contentRedirectSignalSchema,
  contentNotModifiedSignalSchema,
  z.object({ kind: z.literal('ok'), etag: z.string().trim().nullable(), payload: pageDetailPayloadSchema }),
])
export type ContentPageBySlugOutput = z.output<typeof contentPageBySlugOutputSchema>

export const contentCommentsByKeyInputSchema = z.object({
  pageKey: z.string().trim(),
})

export const contentCommentsByKeyOutputSchema = detailPageCommentsSchema

export const SEARCH_KEYWORD_MAX_LENGTH = 200

export const contentSearchInputSchema = z.object({
  keyword: z.string().trim().max(SEARCH_KEYWORD_MAX_LENGTH).optional(),
  num: z.string().trim().optional(),
  ifNoneMatch: z.string().trim().optional(),
})

export const contentSearchOutputSchema = z.union([
  contentRedirectSignalSchema,
  contentNotModifiedSignalSchema,
  z.object({
    kind: z.literal('ok'),
    etag: z.string().trim(),
    listing: listingPageLoaderDataSchema,
  }),
])
export type ContentSearchOutput = z.output<typeof contentSearchOutputSchema>

export const contentCategoriesListInputSchema = z.object({
  ifNoneMatch: z.string().trim().optional(),
})

export const contentCategoriesListOutputSchema = z.union([
  contentNotModifiedSignalSchema,
  z.object({
    kind: z.literal('ok'),
    etag: z.string().trim(),
    payload: z.object({ categories: z.array(categorySchema) }),
  }),
])
export type ContentCategoriesListOutput = z.output<typeof contentCategoriesListOutputSchema>

export const contentArchivesInputSchema = z.object({
  ifNoneMatch: z.string().trim().optional(),
})

export const contentArchivesOutputSchema = z.union([
  contentNotModifiedSignalSchema,
  z.object({
    kind: z.literal('ok'),
    etag: z.string().trim(),
    payload: z.object({
      resolvedPosts: z.array(listingPostCardWithMetadataSchema),
      listingNowIso: z.string().trim(),
    }),
  }),
])
export type ContentArchivesOutput = z.output<typeof contentArchivesOutputSchema>
