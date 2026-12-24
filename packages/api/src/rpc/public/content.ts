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

export const contentContract = {
  bootstrap: defineQuery({ publicRead: true, installGateExempt: true })
    .input(contentBootstrapInputSchema)
    .output(contentBootstrapOutputSchema),
  home: defineQuery({ publicRead: true }).input(contentHomeInputSchema).output(contentHomeOutputSchema),
  posts: {
    list: defineQuery({ publicRead: true }).input(contentPostsListInputSchema).output(contentPostsListOutputSchema),
    bySlug: defineQuery({ publicRead: true }).input(contentPostBySlugInputSchema).output(contentPostBySlugOutputSchema),
  },
  pages: {
    bySlug: defineQuery({ publicRead: true }).input(contentPageBySlugInputSchema).output(contentPageBySlugOutputSchema),
  },
  comments: {
    byKey: defineQuery({ publicRead: true })
      .input(contentCommentsByKeyInputSchema)
      .output(contentCommentsByKeyOutputSchema),
  },
  search: defineQuery({ publicRead: true }).input(contentSearchInputSchema).output(contentSearchOutputSchema),
  categories: {
    list: defineQuery({ publicRead: true })
      .input(contentCategoriesListInputSchema)
      .output(contentCategoriesListOutputSchema),
  },
  archives: defineQuery({ publicRead: true }).input(contentArchivesInputSchema).output(contentArchivesOutputSchema),
}
