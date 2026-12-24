import type { VariantProps } from '@kobato/sdk/document/cva'
import type { QRCodeSVG as QRCodeSVGComponent } from 'qrcode.react'
import type { ReactNode } from 'react'

import { Button, buttonVariants } from '@kobato/sdk/document/ui/button'
import { IconButtonContent } from '@kobato/sdk/document/ui/icon-button-content'
import { Suspense, lazy, useCallback, useState } from 'react'

import { LazyPopup as Popup } from '@/ui/widgets/LazyPopup'

export interface QRDialogProps extends VariantProps<typeof buttonVariants> {
  url: string
  name: string
  title: string
  trigger: ReactNode
}

const QR_CODE_SIZE = 194

const QRCodeSVG = lazy<typeof QRCodeSVGComponent>(async () => {
  const mod = await import('qrcode.react')
  return { default: mod.QRCodeSVG }
})

export function QRDialog({ url, name, title, trigger, variant, size, shape }: QRDialogProps) {
  const [open, setOpen] = useState(false)

  const handleOpen = useCallback(() => setOpen(true), [])
  const handleClose = useCallback(() => setOpen(false), [])

  return (
    <>
      <Button
        variant={variant ?? 'dark'}
        size={size ?? 'iconSm'}
        shape={shape ?? 'circle'}
        title={name}
        aria-label={title}
        onClick={handleOpen}
      >
        <IconButtonContent>{trigger}</IconButtonContent>
      </Button>
      {open && (
        <Popup open={open} onClose={handleClose} aria-label={title}>
          <div className="text-center">
            <div className="text-xl leading-tight font-semibold">{title}</div>
            <p className="mt-1 mb-2 text-base">{name}</p>
            <div className="mx-auto flex size-qr-dialog items-center justify-center rounded-md bg-canvas p-2 text-brand-dark dark:bg-ink-on-dark">
              <Suspense fallback={null}>
                <QRCodeSVG
                  value={url}
                  level="M"
                  marginSize={2}
                  size={QR_CODE_SIZE}
                  title={title}
                  bgColor="transparent"
                  fgColor="currentColor"
                />
              </Suspense>
            </div>
          </div>
        </Popup>
      )}
    </>
  )
}
