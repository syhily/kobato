export function Loader({ isLazyLoading }: { isLazyLoading?: boolean }) {
  if (isLazyLoading) {
    return (
      <div className="inset-y-0 w-full p-6 text-center">
        <div className="inline-block size-12.5 animate-spin rounded-full border border-black/10 before:z-10 before:mt-chrome-icon before:block before:size-chrome-icon before:rounded-full before:bg-grey-800"></div>
      </div>
    )
  }
  return (
    <div className="absolute inset-y-0 left-0 flex w-full items-center justify-center overflow-hidden">
      <div className="relative inline-block size-12.5 animate-spin rounded-full border border-black/10 before:z-10 before:mt-chrome-icon before:block before:size-chrome-icon before:rounded-full before:bg-grey-800"></div>
    </div>
  )
}
