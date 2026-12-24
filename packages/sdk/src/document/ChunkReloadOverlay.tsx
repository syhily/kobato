import { cn } from 'cn'
import { useEffect, useState } from 'react'

import { BrandLogo } from './BrandLogo'
import { subscribeChunkReload } from './chunk-reload'
import { useI18n } from './I18nProvider'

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
