import { Fragment } from 'react'

import { Skeleton } from '@/ui/design/components/skeleton'

export function PostsSkeleton() {
  return (
    <>
      {Array.from({ length: 4 }, (_, i) => (
        <Fragment key={`skeleton-${i}`}>
          <div className="flex items-center gap-4 px-4 py-3">
            <div className="aspect-16/10 w-admin-thumb">
              <Skeleton fill />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="h-4 w-48">
                <Skeleton fill />
              </div>
              <div className="h-3 w-32">
                <Skeleton fill />
              </div>
              <div className="h-3 w-20">
                <Skeleton fill />
              </div>
            </div>
            <div className="hidden h-3 w-10 md:block">
              <Skeleton fill />
            </div>
            <div className="h-sidebar-item w-admin-col-narrow">
              <Skeleton fill radius="xl" />
            </div>
          </div>
        </Fragment>
      ))}
    </>
  )
}
