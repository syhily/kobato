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
  bootstrap: defineQuery({ access: 'public', publicRead: true, installGateExempt: true })
    .input(contentBootstrapInputSchema)
    .output(contentBootstrapOutputSchema),
  home: defineQuery({ access: 'public', publicRead: true })
    .input(contentHomeInputSchema)
    .output(contentHomeOutputSchema),
  posts: {
    list: defineQuery({ access: 'public', publicRead: true })
      .input(contentPostsListInputSchema)
      .output(contentPostsListOutputSchema),
    bySlug: defineQuery({ access: 'public', publicRead: true })
      .input(contentPostBySlugInputSchema)
      .output(contentPostBySlugOutputSchema),
  },
  pages: {
    bySlug: defineQuery({ access: 'public', publicRead: true })
      .input(contentPageBySlugInputSchema)
      .output(contentPageBySlugOutputSchema),
  },
  comments: {
    byKey: defineQuery({ access: 'public', publicRead: true })
      .input(contentCommentsByKeyInputSchema)
      .output(contentCommentsByKeyOutputSchema),
  },
  search: defineQuery({ access: 'public', publicRead: true })
    .input(contentSearchInputSchema)
    .output(contentSearchOutputSchema),
  categories: {
    list: defineQuery({ access: 'public', publicRead: true })
      .input(contentCategoriesListInputSchema)
      .output(contentCategoriesListOutputSchema),
  },
  archives: defineQuery({ access: 'public', publicRead: true })
    .input(contentArchivesInputSchema)
    .output(contentArchivesOutputSchema),
}
