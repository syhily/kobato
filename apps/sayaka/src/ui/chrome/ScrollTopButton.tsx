import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { Button } from '@kobato/sdk/document/ui/button'
import { IconButtonContent } from '@kobato/sdk/document/ui/icon-button-content'
import { useShowOnScroll } from '@kobato/sdk/document/use-show-on-scroll'
import { ArrowUpIcon } from 'lucide-react'

export function ScrollTopButton() {
  const show = useShowOnScroll()
  const { t } = useI18n()
  return (
    <li
      aria-hidden={!show}
      className={cn(
        'transform-gpu',
        'transition-opacity duration-150 ease-out',
        show ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      <Button
        variant="fab"
        size="iconLg"
        shape="pill"
        aria-label={t('public.chrome.scrollTop')}
        tabIndex={show ? 0 : -1}
        onClick={() => window.scrollTo({ left: 0, top: 0, behavior: 'smooth' })}
      >
        <IconButtonContent>
          <ArrowUpIcon size="1em" aria-hidden className="m-icon-inset" />
        </IconButtonContent>
      </Button>
    </li>
  )
}
