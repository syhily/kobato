import { sitemapInputSchema, sitemapOutputSchema } from '../../contracts/public/sitemap'
import { defineQuery } from '../define-procedure'

export const sitemapContract = {
  xml: defineQuery({ publicRead: true }).input(sitemapInputSchema).output(sitemapOutputSchema),
}
