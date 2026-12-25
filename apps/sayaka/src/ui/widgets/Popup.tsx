import type { ReactNode } from 'react'

import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { XIcon } from 'lucide-react'
import { use, useRef } from 'react'
import { browser } from 'react-dom'

type PopupSize = 'sm' | 'md' | 'lg'

export interface PopupProps {
  open: boolean
  onClose: () => void
  size?: PopupSize
  initialFocus?: 'control' | 'dialog'
  'aria-label'?: string
  'aria-labelledby'?: string
  children: ReactNode
}

const BODY_SIZE_CLASS: Record<PopupSize, string> = {
  sm: 'max-w-popup-sm w-auto',
  md: 'max-w-popup-md',
  lg: 'max-w-popup-lg',
}

const CONTENT_SIZE_CLASS: Record<PopupSize, string> = {
  sm: 'py-7 px-10',
  md: 'p-7',
  lg: 'p-7',
}

export function Popup({
  open,
  onClose,
  size = 'sm',
  initialFocus = 'control',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  children,
}: PopupProps) {
  use(browser())
  const { t } = useI18n()
  const dialogRef = useRef<HTMLDivElement | null>(null)

  return (
    <BaseDialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose()
        }
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop
          data-slot="popup-backdrop"
          aria-hidden="true"
          className="fixed inset-0 z-popup bg-scrim/80 backdrop-blur-sm transition-opacity duration-300 ease-out-expo data-ending-style:opacity-0 data-starting-style:opacity-0"
        />
        <BaseDialog.Popup
          ref={dialogRef}
          initialFocus={initialFocus === 'dialog' ? dialogRef : undefined}
          aria-modal="true"
          aria-hidden={open ? undefined : true}
          aria-label={ariaLabelledBy === undefined ? ariaLabel : undefined}
          aria-labelledby={ariaLabelledBy}
          className={cn(
            'fixed top-1/2 left-1/2 z-popup w-[95%] -translate-x-1/2 -translate-y-1/2 transition-all duration-300 ease-out-expo focus:outline-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 md:w-full',
            BODY_SIZE_CLASS[size],
          )}
        >
          <div
            className={cn(
              'relative rounded-lg bg-canvas text-foreground transition-transform duration-300 ease-out-expo data-ending-style:translate-y-5 data-starting-style:translate-y-7.5',
              CONTENT_SIZE_CLASS[size],
            )}
          >
            {children}
          </div>
          <BaseDialog.Close
            type="button"
            aria-label={t('common.action.close')}
            className="absolute bottom-0 left-1/2 z-10 flex size-8 -translate-x-1/2 translate-y-1/2 appearance-none items-center justify-center rounded-full border-0 bg-canvas p-0 shadow-popup-close transition-colors duration-150 ease-out hover:bg-popup-close-hover focus-visible:bg-popup-close-hover"
          >
            <XIcon size={22} aria-hidden className="inline-block align-middle text-muted-foreground" />
          </BaseDialog.Close>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
