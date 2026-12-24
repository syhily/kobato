import { useHydrated } from '@kobato/sdk/document/use-hydrated'
import { type ReactNode, Suspense } from 'react'
export function LazyCardEditor({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  const hydrated = useHydrated()
  if (!hydrated) {
    return <>{fallback}</>
  }
  return <Suspense fallback={fallback}>{children}</Suspense>
}
