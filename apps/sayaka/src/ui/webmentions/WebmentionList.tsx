import type { PublicWebmentionWire } from '@kobato/api/contracts/public/webmentions'

import { formatLocalDate } from '@kobato/api/floor/settings/site-date'
import { tryParseUrl } from '@kobato/api/floor/utils/safe-url'
import { useSiteIdentity } from '@kobato/sdk/document/blog-settings-context'
import { useI18n } from '@kobato/sdk/document/I18nProvider'

function authorLabel(mention: PublicWebmentionWire): string {
  if (mention.authorName !== null && mention.authorName !== '') {
    return mention.authorName
  }
  return tryParseUrl(mention.sourceUrl)?.hostname ?? mention.sourceUrl
}

function WebmentionCard({ mention }: { mention: PublicWebmentionWire }) {
  const config = useSiteIdentity()
  return (
    <li className="border-b border-border/60 py-4 last:border-b-0">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-sm font-medium">{authorLabel(mention)}</span>
        <time dateTime={mention.createdAt} className="text-xs text-muted-foreground tabular-nums">
          {formatLocalDate(new Date(mention.createdAt), 'yyyy-MM-dd', config)}
        </time>
      </div>
      <a
        href={mention.sourceUrl}
        target="_blank"
        rel="noreferrer"
        className="mt-1 inline-block break-all text-inherit hover:underline"
      >
        {mention.title ?? mention.sourceUrl}
      </a>
      {mention.summary !== null && (
        <p className="mt-1 line-clamp-2 text-sm text-subtle-foreground">{mention.summary}</p>
      )}
    </li>
  )
}

function CompactGroup({ label, mentions }: { label: string; mentions: PublicWebmentionWire[] }) {
  if (mentions.length === 0) {
    return null
  }
  return (
    <div className="mt-6">
      <div className="mb-2 text-sm font-semibold">
        {label} <small className="text-xs">({mentions.length})</small>
      </div>
      <p className="text-sm text-subtle-foreground">
        {mentions.map((mention, index) => (
          <span key={mention.id}>
            {index > 0 && '、'}
            <a href={mention.sourceUrl} target="_blank" rel="noreferrer" className="text-inherit hover:underline">
              {authorLabel(mention)}
            </a>
          </span>
        ))}
      </p>
    </div>
  )
}

export function WebmentionList({ mentions }: { mentions: PublicWebmentionWire[] }) {
  const { t } = useI18n()
  if (mentions.length === 0) {
    return null
  }
  const cards = mentions.filter((mention) => mention.type === 'mention' || mention.type === 'reply')
  const likes = mentions.filter((mention) => mention.type === 'like')
  const reposts = mentions.filter((mention) => mention.type === 'repost')
  return (
    <section id="webmentions" className="pt-12" aria-label={t('public.webmentions.title')}>
      <div className="mb-6 text-xl leading-body font-semibold">
        {t('public.webmentions.title')} <small className="text-sm">({mentions.length})</small>
      </div>
      {cards.length > 0 && (
        <ul>
          {cards.map((mention) => (
            <WebmentionCard key={mention.id} mention={mention} />
          ))}
        </ul>
      )}
      <CompactGroup label={t('public.webmentions.likes')} mentions={likes} />
      <CompactGroup label={t('public.webmentions.reposts')} mentions={reposts} />
    </section>
  )
}
