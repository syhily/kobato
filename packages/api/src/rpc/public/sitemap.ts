import { sitemapInputSchema, sitemapOutputSchema } from '@kobato/api/contracts/public/sitemap'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const sitemapContract = {
  xml: defineQuery({ access: 'public', publicRead: true }).input(sitemapInputSchema).output(sitemapOutputSchema),
}
