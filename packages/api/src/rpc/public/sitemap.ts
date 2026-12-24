import { sitemapInputSchema, sitemapOutputSchema } from '../../contracts/public/sitemap'
import { defineProcedure } from '../define-procedure'

export const sitemapContract = {
  xml: defineProcedure({ method: 'GET', path: '/sitemap/xml' }, { publicRead: true })
    .input(sitemapInputSchema)
    .output(sitemapOutputSchema),
}
