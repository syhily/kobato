import type { EmailRuleName } from '@kobato/server/infra/email/render'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { Hr, Link, Text } from '@kobato/server/infra/email/render'
import { RawEmailHtml } from '@kobato/server/infra/email/safe-html'
import { EmailLayout } from '@kobato/server/infra/email/templates/layout/EmailLayout'

export type AdminNotificationRow = { label?: string; value: string } | { html: string }

interface Props {
  t: ServerTranslator
  receiver?: string
  preview: string
  title: string
  contextLine?: { label: string; link: { text: string; href: string } }
  mutedNote?: string
  rows: AdminNotificationRow[]
  cta: { label: string; href: string }
  footerNote?: string
}

function rowRule(index: number, total: number): EmailRuleName {
  const first = index === 0
  const last = index === total - 1
  if (first && last) {
    return 'admin-row-first-last'
  }
  if (first) {
    return 'admin-row-first'
  }
  return last ? 'admin-row-last' : 'admin-row'
}

export function AdminNotificationEmail({
  t,
  receiver,
  preview,
  title,
  contextLine,
  mutedNote,
  rows,
  cta,
  footerNote,
}: Props) {
  const siteIdentity = requireSettingsSection('siteIdentity')
  return (
    <EmailLayout t={t} receiver={receiver ?? siteIdentity.author.name} preview={preview}>
      <Text emailRule="title" dark="text-primary">
        {title}
      </Text>

      {contextLine && (
        <Text emailRule="copy" dark="text-secondary">
          {contextLine.label}
          <Link href={contextLine.link.href} emailRule="context-link" dark="text-primary">
            {contextLine.link.text}
          </Link>
        </Text>
      )}

      {mutedNote && (
        <Text emailRule="muted-note" dark="text-muted">
          {mutedNote}
        </Text>
      )}

      <div data-email-rule="card-alt" data-email-dark="card-alt">
        {rows.map((row, index) => {
          if ('html' in row) {
            return <RawEmailHtml key={row.html} html={row.html} emailRule="content" dark="text-secondary" />
          }
          const key = `${row.label ?? ''}${row.value}`
          return (
            <Text
              key={key}
              emailRule={rowRule(index, rows.length)}
              dark={index === 0 ? 'text-secondary' : 'text-muted'}
            >
              {row.label}
              {row.value}
            </Text>
          )
        })}
      </div>

      <Hr dark="border" />

      <div data-email-rule="cta-pad">
        <Link href={cta.href} target="_blank" rel="noreferrer" emailRule="cta" dark="cta">
          {cta.label}
        </Link>
      </div>

      {footerNote && (
        <Text emailRule="admin-footer-note" dark="text-muted">
          {footerNote}
        </Text>
      )}
    </EmailLayout>
  )
}

export default AdminNotificationEmail
