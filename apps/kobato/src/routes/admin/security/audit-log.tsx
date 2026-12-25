import { titleMeta } from '@kobato/api/floor/catalog/seo/meta'
import { useQuery } from '@tanstack/react-query'

import type { RouteHandle } from '@/root'

import { rootBootstrapQueryOptions } from '@/lib/root-bootstrap'
import { AuditLogView } from '@/ui/audit/AuditLogView'

export const handle: RouteHandle = { minRole: 'admin' }

export const meta = titleMeta('meta.title.admin.auditLog')

export default function AuditLogPage() {
  const { data: boot } = useQuery(rootBootstrapQueryOptions)
  const retentionDays = boot?.blogSettings?.limits?.auditLogDbRetentionDays ?? 30
  return <AuditLogView retentionDays={retentionDays} />
}
