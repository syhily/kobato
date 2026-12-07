import type { AdminPageDto } from '@kobato/api/contracts/admin/pages'

import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

import { formatContentEntityDate } from '@/ui/design/components/list/content-entity-date'
import { ContentEntityRow } from '@/ui/design/components/list/ContentEntityRow'

interface PageRowProps {
  page: AdminPageDto
}

export function PageRow({ page }: PageRowProps) {
  const { locale, t } = useI18n()
  const { timeZone } = useSiteIdentity()

  const dateText = formatContentEntityDate({
    published: page.published,
    dateIso: page.published ? page.publishedAt : page.updatedAt,
    locale,
    timeZone,
    t,
  })

  return (
    <ContentEntityRow
      row={page}
      editTo={`/editor/page/${page.id}`}
      subtitle={
        <>
          <span className="font-mono">/{page.slug}</span>
          {' · '}
          {page.authorName || '—'}
          {' · '}
          {dateText}
        </>
      }
    />
  )
}
