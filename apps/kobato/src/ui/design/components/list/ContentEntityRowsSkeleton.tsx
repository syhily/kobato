import { Skeleton } from '@kobato/sdk/document/ui/skeleton'

interface ContentEntityRowsSkeletonProps {
  rows: number
}

export function ContentEntityRowsSkeleton({ rows }: ContentEntityRowsSkeletonProps) {
  return (
    <div className="divide-y">
      {Array.from({ length: rows }, (_, i) => (
        <div key={`skeleton-${i}`} className="flex items-center gap-4 px-4 py-3">
          <div className="aspect-16/10 w-admin-thumb shrink-0">
            <Skeleton fill radius="xl" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="h-4 w-3/5">
              <Skeleton fill />
            </div>
            <div className="h-3 w-2/5">
              <Skeleton fill />
            </div>
            <div className="h-3 w-16">
              <Skeleton fill />
            </div>
          </div>
          <div className="hidden h-4 w-admin-col-narrow md:block">
            <Skeleton fill />
          </div>
          <div className="h-sidebar-item w-admin-col-narrow">
            <Skeleton fill radius="xl" />
          </div>
        </div>
      ))}
    </div>
  )
}
