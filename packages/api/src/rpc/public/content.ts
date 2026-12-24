import {
  contentArchivesInputSchema,
  contentArchivesOutputSchema,
  contentBootstrapInputSchema,
  contentBootstrapOutputSchema,
  contentCategoriesListInputSchema,
  contentCategoriesListOutputSchema,
  contentCommentsByKeyInputSchema,
  contentCommentsByKeyOutputSchema,
  contentHomeInputSchema,
  contentHomeOutputSchema,
  contentPageBySlugInputSchema,
  contentPageBySlugOutputSchema,
  contentPostBySlugInputSchema,
  contentPostBySlugOutputSchema,
  contentPostsListInputSchema,
  contentPostsListOutputSchema,
  contentSearchInputSchema,
  contentSearchOutputSchema,
} from '@kobato/api/contracts/public/content'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const contentBootstrapContract = {
  bootstrap: defineQuery({ publicRead: true, installGateExempt: true })
    .input(contentBootstrapInputSchema)
    .output(contentBootstrapOutputSchema),
}

export const contentListingsContract = {
  home: defineQuery({ publicRead: true }).input(contentHomeInputSchema).output(contentHomeOutputSchema),
  postsList: defineQuery({ publicRead: true }).input(contentPostsListInputSchema).output(contentPostsListOutputSchema),
  search: defineQuery({ publicRead: true }).input(contentSearchInputSchema).output(contentSearchOutputSchema),
  categoriesList: defineQuery({ publicRead: true })
    .input(contentCategoriesListInputSchema)
    .output(contentCategoriesListOutputSchema),
  archives: defineQuery({ publicRead: true }).input(contentArchivesInputSchema).output(contentArchivesOutputSchema),
}

export const contentDetailContract = {
  postBySlug: defineQuery({ publicRead: true })
    .input(contentPostBySlugInputSchema)
    .output(contentPostBySlugOutputSchema),
  pageBySlug: defineQuery({ publicRead: true })
    .input(contentPageBySlugInputSchema)
    .output(contentPageBySlugOutputSchema),
}

export const contentCommentsContract = {
  byKey: defineQuery({ publicRead: true })
    .input(contentCommentsByKeyInputSchema)
    .output(contentCommentsByKeyOutputSchema),
}

export const contentContract = {
  bootstrap: contentBootstrapContract.bootstrap,
  home: contentListingsContract.home,
  posts: { list: contentListingsContract.postsList, bySlug: contentDetailContract.postBySlug },
  pages: { bySlug: contentDetailContract.pageBySlug },
  comments: { byKey: contentCommentsContract.byKey },
  search: contentListingsContract.search,
  categories: { list: contentListingsContract.categoriesList },
  archives: contentListingsContract.archives,
}
