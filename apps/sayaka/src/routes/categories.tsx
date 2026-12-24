import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

import { getSayakaContext } from '@/server/request-context'
import { listingHeaders } from '@/server/route-cache-headers'
import { ifNoneMatchOf, respondListingPayload } from '@/server/unwrap'
import { CategoriesBody } from '@/ui/post/CategoriesBody'

import type { Route } from './+types/categories'

export async function loader({ request, context }: Route.LoaderArgs) {
  const ctx = getSayakaContext({ context })
  return respondListingPayload(
    ctx,
    ctx.client.public.content.categories.list({
      ifNoneMatch: ifNoneMatchOf(request),
    }),
  )
}

export const headers = listingHeaders

export const meta = titleMeta('meta.title.public.categories')

export default function CategoriesRoute({ loaderData }: Route.ComponentProps) {
  const { t } = useI18n()
  return <CategoriesBody title={t('public.categories.title')} categories={loaderData.categories} />
}
