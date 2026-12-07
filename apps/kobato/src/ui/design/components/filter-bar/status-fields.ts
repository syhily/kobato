import type { FilterQueryPatch } from '@/ui/design/components/filter-bar/types'

export function deriveStatusQueryFields(status: string, statusMap: Record<string, FilterQueryPatch>): FilterQueryPatch {
  if (status === 'deleted') {
    return { deletedStatus: 'deleted' }
  }
  return { deletedStatus: 'normal', ...statusMap[status] }
}
