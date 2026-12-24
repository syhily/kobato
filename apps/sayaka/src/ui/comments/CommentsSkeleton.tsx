import { cn } from '@kobato/sdk/document/cn'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

const SHIMMER_LINE_CLASS = 'h-4 rounded-input skeleton-shimmer animate-comments-shimmer motion-reduce:animate-none'

export function CommentsSkeleton() {
  const { t } = useI18n()
  return (
    <div id="comments" className="pt-12" aria-busy="true" aria-live="polite">
      <div className="mb-6 text-xl leading-body font-semibold">
        {t('public.comments.title')}{' '}
        <small className="font-theme text-sm text-ink-4">{t('public.comments.loadingInline')}</small>
      </div>
      <div className="flex flex-col gap-3">
        <div className={SHIMMER_LINE_CLASS} />
        <div className={cn(SHIMMER_LINE_CLASS, 'w-3/5')} />
        <div className={SHIMMER_LINE_CLASS} />
      </div>
    </div>
  )
}
