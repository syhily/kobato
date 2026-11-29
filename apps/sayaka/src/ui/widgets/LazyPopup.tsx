import { Suspense, lazy } from 'react'

import type { PopupProps } from '@/ui/widgets/Popup'

const Popup = lazy(() => import('@/ui/widgets/Popup').then((module) => ({ default: module.Popup })))

export function LazyPopup(props: PopupProps) {
  return (
    <Suspense fallback={null}>
      <Popup {...props} />
    </Suspense>
  )
}
