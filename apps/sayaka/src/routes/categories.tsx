import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

import { respondListing } from '@/server/content-response'
import { listingHeaders } from '@/server/headers'
import { getSayakaContext } from '@/server/request-context'
import { CategoriesBody } from '@/ui/post/CategoriesBody'

import type { Route } from './+types/categories'

export async function loader({ context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return respondListing(ctx, (options) => ctx.client.public.content.categories.list({}, options))
}

export const headers = listingHeaders

export const meta = titleMeta('meta.title.public.categories')

export default function CategoriesRoute({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  return <CategoriesBody title={t('public.categories.title')} categories={loaderData.categories} />
}
