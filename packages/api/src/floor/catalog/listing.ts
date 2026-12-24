import type { ListingPostCardWithMetadata } from '@kobato/api/floor/catalog/model'
import type { SeoMetaDescriptor } from '@kobato/api/floor/catalog/seo/meta'

export interface ListingPageLoaderData<TExtra = undefined> {
  pageNum: number
  totalPage: number
  rootPath: string
  resolvedPosts: ListingPostCardWithMetadata[]
  title?: string
  description?: string
  seo: SeoMetaDescriptor[]
  extra: TExtra
  listingNowIso: string
}

export interface PublicListingLoaderData<TExtra = undefined> extends ListingPageLoaderData<TExtra> {
  eid: string | null
}

export interface ListingExtraArgs<TPost = ListingPostCardWithMetadata> {
  resolvedPosts: TPost[]
  pageNum: number
  totalPage: number
}

export function clampOffset(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 0) {
    return 0
  }
  return Math.floor(value)
}
