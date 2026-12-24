import type { EmailDarkName, EmailRuleName } from '@kobato/server/infra/email/render'

export function RawEmailHtml({
  html,
  tag = 'div',
  emailRule,
  dark,
}: {
  html: string
  tag?: 'div' | 'span'
  emailRule?: EmailRuleName
  dark?: EmailDarkName | readonly EmailDarkName[]
}) {
  const Tag = tag
  const darkAttribute = dark === undefined ? undefined : typeof dark === 'string' ? dark : dark.join(' ')
  return (
    <Tag
      data-email-rule={emailRule}
      data-email-dark={darkAttribute}
      data-safe-html-strategy="email"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
