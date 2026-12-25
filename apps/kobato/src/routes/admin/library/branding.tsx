import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { projectAssetsForAdmin } from '@kobato/api/floor/settings/projection'
import { useQuery } from '@tanstack/react-query'

import type { RouteHandle } from '@/root'

import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { BrandingView } from '@/ui/branding/BrandingView'

export const handle: RouteHandle = { minRole: 'admin' }

export const meta = titleMeta('meta.title.admin.branding')

export default function WpAdminBrandingRoute() {
  const { data: boot } = useQuery(rootBootstrapQueryOptions)
  const bundle = boot?.blogSettings
  const branding = bundle?.assets ? (projectAssetsForAdmin(bundle.assets).branding ?? null) : null
  return <BrandingView branding={branding} />
}
