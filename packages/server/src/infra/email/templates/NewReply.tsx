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
  sourceContent: string
  replyContent: string
  replyLink: string
}

export function NewReply({ t, site, receiver, postTitle, postLink, sourceContent, replyContent, replyLink }: Props) {
  const resetPasswordLink = `${site.website}/admin/signin?action=lostpassword`

  return (
    <EmailLayout t={t} site={site} receiver={receiver} preview={t.format('email.newReply.preview', { postTitle })}>
      <Text emailRule="title" dark="text-primary">
        {t.format('email.newReply.title')}
      </Text>

      <Text emailRule="copy" dark="text-secondary">
        {t.format('email.newReply.contextPrefix')}
        <Link href={postLink} emailRule="context-link" dark="text-primary">
          {postTitle}
        </Link>
        {t.format('email.newReply.contextSuffix')}
      </Text>

      <Text emailRule="label" dark="text-secondary">
        {t.format('email.newReply.sourceLabel')}
      </Text>
      <div data-email-rule="card" data-email-dark="card">
        <RawEmailHtml html={sourceContent} emailRule="content" dark="text-secondary" />
      </div>

      <Text emailRule="label" dark="text-secondary">
        {t.format('email.newReply.replyLabel')}
      </Text>
      <div data-email-rule="card-alt" data-email-dark="card-alt">
        <RawEmailHtml html={replyContent} emailRule="content" dark="text-secondary" />
      </div>

      <div data-email-rule="cta-pad">
        <Link href={replyLink} target="_blank" rel="noreferrer" emailRule="cta" dark="cta">
          {t.format('email.newReply.cta')}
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

export default NewReply
