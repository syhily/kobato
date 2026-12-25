import type { SiteIdentitySettings } from '@kobato/api/floor/settings/types'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { Hr, Link, Text } from '@kobato/server/infra/email/render'
import { RawEmailHtml } from '@kobato/server/infra/email/safe-html'
import { EmailLayout } from '@kobato/server/infra/email/templates/layout/EmailLayout'

interface Props {
  t: ServerTranslator
  site: SiteIdentitySettings
  receiver: string
  postTitle: string
  postLink: string
  commentContent: string
  commentLink: string
}

export function ApprovedComment({ t, site, receiver, postTitle, postLink, commentContent, commentLink }: Props) {
  const resetPasswordLink = `${site.website}/admin/signin?action=lostpassword`

  return (
    <EmailLayout
      t={t}
      site={site}
      receiver={receiver}
      preview={t.format('email.commentApproved.preview', { postTitle })}
    >
      <Text emailRule="title" dark="text-primary">
        {t.format('email.commentApproved.title')}
      </Text>

      <Text emailRule="copy" dark="text-secondary">
        {t.format('email.commentApproved.contextPrefix')}
        <Link href={postLink} emailRule="context-link" dark="text-primary">
          {postTitle}
        </Link>
        {t.format('email.commentApproved.contextSuffix')}
      </Text>

      <div data-email-rule="card-alt" data-email-dark="card-alt">
        <RawEmailHtml html={commentContent} emailRule="content" dark="text-secondary" />
      </div>

      <div data-email-rule="cta-pad">
        <Link href={commentLink} target="_blank" rel="noreferrer" emailRule="cta" dark="cta">
          {t.format('email.commentApproved.cta')}
        </Link>
      </div>

      <Hr dark="border" />

      <Text emailRule="history-note" dark="text-muted">
        {t.format('email.common.commentHistoryNote')}
      </Text>
      <Link href={resetPasswordLink} target="_blank" rel="noreferrer" emailRule="reset-link" dark="text-secondary">
        {resetPasswordLink}
      </Link>
    </EmailLayout>
  )
}

export default ApprovedComment
