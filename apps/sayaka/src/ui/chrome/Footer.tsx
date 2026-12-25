import { formatLocalDate } from '@kobato/api/floor/settings/site-date'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { useI18n } from '@kobato/sdk/document/I18nProvider'
import { useDocumentClock } from '@kobato/sdk/document/use-document-clock'

export function Footer() {
  const siteIdentity = useSiteIdentity()
  const { t } = useI18n()
  const { website, title } = siteIdentity
  const thisYear = formatLocalDate(useDocumentClock(), 'yyyy', siteIdentity)
  const { icpNo, moeIcpNo, initialYear } = siteIdentity
  const hasIcp = icpNo || moeIcpNo

  return (
    <footer className="mt-4 flex flex-1 flex-col items-center justify-center gap-1 border-t border-border py-6 text-center text-xs md:mt-4 md:py-8 lg:mt-5 lg:py-10">
      <div className="flex flex-row flex-wrap justify-center gap-[0.5em]">
        <span>{t('public.chrome.copyright', { start: initialYear, end: thisYear })} </span>
        <a href={website} title={title} rel="home" className="text-foreground hover:text-primary">
          {title}
        </a>
      </div>
      {hasIcp && (
        <div className="flex flex-row flex-wrap justify-center gap-[0.5em]">
          {icpNo && (
            <a
              href="https://beian.miit.gov.cn"
              rel="nofollow noreferrer"
              target="_blank"
              title={t('public.chrome.icpTitle')}
              className="text-foreground hover:text-primary"
            >
              {icpNo}
            </a>
          )}
          {moeIcpNo && (
            <a
              href={`https://icp.gov.moe/?keyword=${website.replace(/^https?:\/\//, '')}`}
              rel="nofollow noreferrer"
              target="_blank"
              title={t('public.chrome.moeIcpTitle')}
              className="text-foreground hover:text-primary"
            >
              {moeIcpNo}
            </a>
          )}
        </div>
      )}
    </footer>
  )
}
