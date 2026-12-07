import { subscribeChunkReload } from '@kobato/sdk/document/chunk-reload'
import { useEffect, useState } from 'react'

import { BrandLogo } from '@/ui/design/components/BrandLogo'
import { cn } from '@/ui/design/lib/cn'
import { useI18n } from '@/ui/design/lib/I18nProvider'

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
      className={cn('fixed inset-0 flex items-center justify-center', 'bg-surface-body', 'z-(--z-nav-splash)')}
    >
      <div className="relative aspect-1237/300 w-logo-max">
        <BrandLogo alt="" fill draggable={false} />
      </div>
    </output>
  )
}
