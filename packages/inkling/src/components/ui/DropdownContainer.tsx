import { debounce } from '@kobato/document/utils/index'
import { cx } from '@kobato/inkling/utils/cx'
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

const CONTAINER_CLASSES = {
  default: '-z-1 w-full overflow-y-auto bg-white shadow rounded-lg dark:border-grey-800 dark:bg-grey-900',
  search: '-z-1 w-full overflow-y-auto bg-white px-2 py-1 shadow-md dark:bg-grey-950',
} as const

const PLACEMENT_TOP_CLASSES = {
  default: '-top-0.5 -translate-y-full',
  search: '-top-1.5 -translate-y-full rounded-md',
} as const

const PLACEMENT_BOTTOM_CLASSES = {
  default: 'mt-0.5',
  search: 'mt-1.5 rounded-md',
} as const

export type DropdownContainerVariant = keyof typeof CONTAINER_CLASSES

interface DropdownContainerProps {
  dataTestId?: string
  variant?: DropdownContainerVariant
  children?: ReactNode
}

export function DropdownContainer({ dataTestId, variant = 'default', children }: DropdownContainerProps) {
  const divRef = useRef<HTMLUListElement | null>(null)

  const [placement, setPlacement] = useState<'top' | 'bottom'>('bottom')

  const updatePlacement = useCallback(() => {
    const list = divRef.current
    const parent = list?.parentNode
    if (!list || !(parent instanceof HTMLElement)) {
      return
    }

    const box = parent.getBoundingClientRect()
    const bottom = box.bottom
    const spaceBelow = window.innerHeight - bottom

    if (spaceBelow < list.offsetHeight) {
      setPlacement('top')
    } else {
      setPlacement('bottom')
    }
  }, [])

  useLayoutEffect(() => {
    updatePlacement()
  }, [updatePlacement])

  useEffect(() => {
    const updatePlacementDebounced = debounce(() => {
      updatePlacement()
    }, 250)

    const handler = () => updatePlacementDebounced()
    window.addEventListener('resize', handler, { passive: true })

    return () => {
      window.removeEventListener('resize', handler)
      updatePlacementDebounced.cancel()
    }
  }, [updatePlacement])

  return (
    <ul
      ref={divRef}
      className={cx(
        'absolute max-h-popup-list',
        placement === 'top' ? PLACEMENT_TOP_CLASSES[variant] : PLACEMENT_BOTTOM_CLASSES[variant],
        CONTAINER_CLASSES[variant],
      )}
      data-testid={dataTestId ? `${dataTestId}-dropdown` : undefined}
    >
      {children}
    </ul>
  )
}
