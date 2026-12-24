import type { RefObject } from 'react'

import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { useShowOnScroll } from '@kobato/sdk/document/use-show-on-scroll'
import { ArrowUpIcon } from 'lucide-react'

export interface AdminScrollTopButtonProps {
  scrollRootRef?: RefObject<HTMLElement | null>
  lifted?: boolean
}

export function AdminScrollTopButton({ scrollRootRef, lifted = false }: AdminScrollTopButtonProps) {
  const { t } = useI18n()
  const show = useShowOnScroll(300, scrollRootRef)

  return (
    <div
      className={cn(
        'fixed z-40 transition-all duration-200',
        lifted ? 'right-4 bottom-20 lg:right-6 lg:bottom-24' : 'right-4 bottom-4 lg:right-6 lg:bottom-6',
        show ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0',
      )}
    >
      <Button
        type="button"
        variant="secondary-quiet"
        size="iconLg"
        shape="circle"
        elevated
        aria-label={t('public.chrome.scrollTop')}
        onClick={() => {
          const main = scrollRootRef?.current
          if (main) {
            main.scrollTo({ top: 0, behavior: 'smooth' })
          } else {
            window.scrollTo({ left: 0, top: 0, behavior: 'smooth' })
          }
        }}
      >
        <ArrowUpIcon data-icon="lg" />
      </Button>
    </div>
  )
}
