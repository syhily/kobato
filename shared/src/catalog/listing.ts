import type { ListingPostCardWithMetadata } from '@kobato/base/catalog/model'
import type { MetaDescriptor } from 'react-router'

export interface ListingPageLoaderData<TExtra = undefined> {
  pageNum: number
  totalPage: number
  rootPath: string
  resolvedPosts: ListingPostCardWithMetadata[]
  title?: string
  description?: string
  seo: MetaDescriptor[]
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
