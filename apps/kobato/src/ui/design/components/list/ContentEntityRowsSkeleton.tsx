import { Skeleton } from '@kobato/sdk/document/ui/skeleton'

interface ContentEntityRowsSkeletonProps {
  rows: number
}

export function ContentEntityRowsSkeleton({ rows }: ContentEntityRowsSkeletonProps) {
  return (
    <div className="divide-y">
      {Array.from({ length: rows }, (_, i) => (
        <div key={`skeleton-${i}`} className="flex items-center gap-4 px-4 py-3">
          <div className="aspect-16/10 w-25 shrink-0">
            <Skeleton className="size-full rounded-xl" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="h-4 w-3/5">
              <Skeleton className="size-full" />
            </div>
            <div className="h-3 w-2/5">
              <Skeleton className="size-full" />
            </div>
            <div className="h-3 w-16">
              <Skeleton className="size-full" />
            </div>
          </div>
          <div className="hidden h-4 w-13 md:block">
            <Skeleton className="size-full" />
          </div>
          <div className="h-8.5 w-13">
            <Skeleton className="size-full rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  )
}
