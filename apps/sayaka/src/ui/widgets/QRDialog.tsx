import type { QRCodeSVG as QRCodeSVGComponent } from 'qrcode.react'
import type { ReactNode } from 'react'

import { IconButtonContent } from '@kobato/sdk/document/ui/icon-button-content'
import { Suspense, lazy, useCallback, useState } from 'react'

import { PublicButton } from '@/ui/design/components/PublicButton'
import { LazyPopup as Popup } from '@/ui/widgets/LazyPopup'

interface QRDialogProps {
  className?: string
  tone?: 'dark' | 'surface'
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

export function QRDialog({ url, name, title, trigger, tone = 'dark', className }: QRDialogProps) {
  const [open, setOpen] = useState(false)

  const handleOpen = useCallback(() => setOpen(true), [])
  const handleClose = useCallback(() => setOpen(false), [])

  return (
    <>
      <PublicButton
        tone={tone}
        size={tone === 'surface' ? 'icon-lg' : 'icon-sm'}
        shape="circle"
        className={className}
        title={name}
        aria-label={title}
        onClick={handleOpen}
      >
        <IconButtonContent>{trigger}</IconButtonContent>
      </PublicButton>
      <Popup open={open} onClose={handleClose} aria-label={title}>
        <div className="text-center">
          <div className="text-xl leading-tight font-semibold">{title}</div>
          <p className="mt-1 mb-2 text-base">{name}</p>
          <div className="mx-auto flex size-52.5 items-center justify-center rounded-md bg-canvas p-2 text-brand-dark dark:bg-ink-on-dark">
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
    </>
  )
}
