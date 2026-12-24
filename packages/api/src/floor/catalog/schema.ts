import type { ListingPageLoaderData } from '@kobato/api/floor/catalog/listing'
import type {
  Category,
  ClientTag,
  CommentFormUser,
  DetailPageShell,
  DetailPostShell,
  Friend,
  ListingPostCard,
  ListingPostCardWithMetadata,
  PostMetadata,
  SidebarPostLink,
} from '@kobato/api/floor/catalog/model'
import type { SeoMetaDescriptor } from '@kobato/api/floor/catalog/seo/meta'
import type { MarkdownHeading } from '@kobato/api/floor/lexical/headings'

import {
  nullableVerbatimStringSchema,
  optionalVerbatimStringSchema,
  verbatimStringSchema,
} from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

const markdownHeadingSchema: z.ZodType<MarkdownHeading> = z.looseObject({
  depth: z.number(),
  slug: verbatimStringSchema,
  text: verbatimStringSchema,
})

const seoMetaDescriptorSchema: z.ZodType<SeoMetaDescriptor> = z.union([
  z.looseObject({
    tagName: z.literal('link'),
    rel: verbatimStringSchema,
    href: verbatimStringSchema,
    type: optionalVerbatimStringSchema,
    title: optionalVerbatimStringSchema,
    sizes: optionalVerbatimStringSchema,
  }),
  z.looseObject({ name: verbatimStringSchema, content: verbatimStringSchema }),
  z.looseObject({ property: verbatimStringSchema, content: verbatimStringSchema }),
  z.looseObject({ title: verbatimStringSchema }),
])

export const friendSchema: z.ZodType<Friend> = z.looseObject({
  website: verbatimStringSchema,
  description: optionalVerbatimStringSchema,
  homepage: verbatimStringSchema,
  poster: verbatimStringSchema,
  posterThumbhash: optionalVerbatimStringSchema,
})

export const categorySchema: z.ZodType<Category> = z.looseObject({
  name: verbatimStringSchema,
  slug: verbatimStringSchema,
  cover: verbatimStringSchema,
  coverThumbhash: optionalVerbatimStringSchema,
  description: verbatimStringSchema,
  counts: z.number(),
  permalink: verbatimStringSchema,
})

export const clientTagSchema: z.ZodType<ClientTag> = z.looseObject({
  name: verbatimStringSchema,
  slug: verbatimStringSchema,
  counts: z.number(),
  permalink: verbatimStringSchema,
})

export const sidebarPostLinkSchema: z.ZodType<SidebarPostLink> = z.looseObject({
  slug: verbatimStringSchema,
  title: verbatimStringSchema,
  permalink: verbatimStringSchema,
})

export const commentFormUserSchema: z.ZodType<CommentFormUser> = z.looseObject({
  id: verbatimStringSchema,
  name: verbatimStringSchema,
  email: verbatimStringSchema,
  website: nullableVerbatimStringSchema,
  admin: z.boolean(),
})
export const optionalCommentFormUserSchema = z.optional(commentFormUserSchema)

const listingPostCardShape = {
  id: verbatimStringSchema,
  slug: verbatimStringSchema,
  title: verbatimStringSchema,
  summary: verbatimStringSchema,
  cover: verbatimStringSchema,
  coverThumbhash: optionalVerbatimStringSchema,
  permalink: verbatimStringSchema,
  category: verbatimStringSchema,
  date: z.date(),
  published: z.boolean(),
}

export const listingPostCardSchema: z.ZodType<ListingPostCard> = z.looseObject(listingPostCardShape)

const postMetadataSchema: z.ZodType<PostMetadata> = z.looseObject({
  likes: z.number(),
  views: z.number(),
  comments: z.number(),
})

export const listingPostCardWithMetadataSchema: z.ZodType<ListingPostCardWithMetadata> = z.looseObject({
  ...listingPostCardShape,
  meta: postMetadataSchema,
})

const detailShellShape = {
  id: verbatimStringSchema,
  slug: verbatimStringSchema,
  title: verbatimStringSchema,
  summary: verbatimStringSchema,
  cover: verbatimStringSchema,
  coverThumbhash: optionalVerbatimStringSchema,
  permalink: verbatimStringSchema,
  date: z.date(),
  updated: z.date().optional(),
  og: optionalVerbatimStringSchema,
  comments: z.boolean(),
  toc: z.boolean(),
  showUpdated: z.boolean(),
  contentLanguage: nullableVerbatimStringSchema,
  headings: z.array(markdownHeadingSchema),
}

export const detailPostShellSchema: z.ZodType<DetailPostShell> = z.looseObject({
  ...detailShellShape,
  category: verbatimStringSchema,
  tags: z.array(verbatimStringSchema),
})

export const detailPageShellSchema: z.ZodType<DetailPageShell> = z.looseObject({
  ...detailShellShape,
  coverWidth: z.number().optional(),
  coverHeight: z.number().optional(),
})

export const listingPageShape = {
  pageNum: z.number(),
  totalPage: z.number(),
  rootPath: verbatimStringSchema,
  resolvedPosts: z.array(listingPostCardWithMetadataSchema),
  title: optionalVerbatimStringSchema,
  description: optionalVerbatimStringSchema,
  seo: z.array(seoMetaDescriptorSchema),
  listingNowIso: verbatimStringSchema,
} satisfies z.ZodRawShape

export const listingPageLoaderDataSchema: z.ZodType<ListingPageLoaderData> = z.looseObject({
  ...listingPageShape,
  extra: z.undefined(),
})
