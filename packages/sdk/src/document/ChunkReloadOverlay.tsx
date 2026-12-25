import { BrandLogo } from '@kobato/sdk/document/BrandLogo'
import { subscribeChunkReload } from '@kobato/sdk/document/chunk-reload'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { cn } from 'cn'
import { useEffect, useState } from 'react'

export function ChunkReloadOverlay() {
  const [pending, setPending] = useState(false)
  const { t } = useI18n()

  useEffect(() => subscribeChunkReload(() => setPending(true)), [])

  if (!pending) {
    return null
  }

  return (
    <output
      aria-live="polite"
      aria-label={t('public.chrome.loadingLatest')}
      className={cn('fixed inset-0 flex items-center justify-center', 'bg-background', 'z-nav-splash')}
    >
      <div className="relative aspect-1237/300 w-[min(80vw,560px)]">
        <BrandLogo alt="" fill draggable={false} />
      </div>
    </output>
  )
}
