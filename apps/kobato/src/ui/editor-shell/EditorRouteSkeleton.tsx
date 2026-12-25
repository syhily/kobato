import { Skeleton } from '@kobato/sdk/document/ui/skeleton'

const editorColsStyle: { [key: `--${string}`]: string } = { '--editor-cols': 'minmax(0, 1fr) 360px' }

export function EditorRouteSkeleton() {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col gap-0 p-2 md:gap-4 md:p-4">
      <div className="flex items-center gap-3">
        <div className="h-9 w-24">
          <Skeleton className="size-full" />
        </div>
        <div className="h-5 w-48">
          <Skeleton className="size-full" />
        </div>
      </div>
      <div className="grid grow gap-4 lg:grid-cols-(--editor-cols)" style={editorColsStyle}>
        <div className="min-h-120">
          <Skeleton className="size-full" />
        </div>
        <div className="flex flex-col gap-4">
          <div className="h-48">
            <Skeleton className="size-full" />
          </div>
          <div className="h-32">
            <Skeleton className="size-full" />
          </div>
        </div>
      </div>
    </div>
  )
}
