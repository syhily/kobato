import { useI18n } from '@kobato/sdk/document/I18nProvider'

import { emptyStateBoxClass } from '@/ui/post/postChrome'

export function NotWordPressView() {
  const { t } = useI18n()
  return (
    <div className={emptyStateBoxClass}>
      <div className="my-auto">
        <h1 className="text-8xl">404</h1>
        <div>{t('public.chrome.notWordPressTitle')}</div>
        <div className="mt-2 text-muted-foreground">{t('public.chrome.notWordPressDetail')}</div>
      </div>
    </div>
  )
}
