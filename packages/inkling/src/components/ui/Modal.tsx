import type { ReactNode } from 'react'

import CloseIcon from '@kobato/inkling/assets/icons/inkling-close.svg?react'
import Portal from '@kobato/inkling/components/ui/Portal'
import { useInklingLabels } from '@kobato/inkling/hooks/useInklingLabels'
import { useEffect, useRef } from 'react'

export function Modal({ isOpen, onClose, children }: { isOpen?: boolean; onClose: () => void; children?: ReactNode }) {
  const labels = useInklingLabels()
  const dialogRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!isOpen || !dialog) {
      return
    }
    const controlByKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        event.preventDefault()
        onClose()
      }
    }
    dialog.addEventListener('keydown', controlByKeys)
    return () => {
      dialog.removeEventListener('keydown', controlByKeys)
    }
  }, [isOpen, onClose])

  if (!isOpen) {
    return null
  }

  return (
    <Portal>
      <div
        ref={dialogRef}
        className="fixed top-0 left-0 z-40 flex size-full items-start justify-center overflow-auto"
        role="dialog"
        aria-modal
      >
        <div className="fixed inset-0 z-40 h-screen bg-black opacity-60" onClick={onClose}></div>
        <div className="relative z-50 my-8 w-full max-w-137.5 rounded-lg bg-white drop-shadow-2xl dark:bg-black">
          <button
            aria-label={labels['aria.closeDialog']}
            className="absolute top-6 right-6 cursor-pointer"
            type="button"
            autoFocus
            onClick={onClose}
          >
            <CloseIcon className="size-4 stroke-2 text-grey-400" />
          </button>
          {children}
        </div>
      </div>
    </Portal>
  )
}
