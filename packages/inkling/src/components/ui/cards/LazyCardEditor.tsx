import { type ReactNode, Suspense } from 'react'

import { useHydrated } from '../../../hooks/useHydrated'
export function LazyCardEditor({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  const hydrated = useHydrated()
  if (!hydrated) {
    return <>{fallback}</>
  }
  return <Suspense fallback={fallback}>{children}</Suspense>
}
