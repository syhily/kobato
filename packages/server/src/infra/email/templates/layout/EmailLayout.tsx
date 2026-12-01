import type { RichTextTag, ServerTranslator } from '@kobato/server/infra/i18n'

import { TZDate } from '@date-fns/tz'
import { requireSettingsSection } from '@kobato/server/floor/settings/snapshot'
import { Body, Container, Html, Link, Section, Text } from '@kobato/server/infra/email/render'
import { getYear } from 'date-fns'
import { type ReactNode, useState } from 'react'
interface Props {
  t: ServerTranslator
  receiver: string
  preview?: string
  children: ReactNode
}

interface FooterSiteLinkProps {
  href: string
  children: ReactNode
}

function FooterSiteLink({ href, children }: FooterSiteLinkProps) {
  return (
    <Link href={href} emailRule="footer-link" dark="text-muted" target="_blank" rel="noreferrer">
      {children}
    </Link>
  )
}

function siteLinkRenderer(href: string): RichTextTag {
  return (chunks) => <FooterSiteLink href={href}>{chunks}</FooterSiteLink>
}

export function EmailLayout({ t, receiver, preview, children }: Props) {
  const siteIdentity = requireSettingsSection('siteIdentity')
  const [year] = useState(() => getYear(new TZDate(Date.now(), siteIdentity.timeZone)))

  return (
    <Html lang={t.locale}>
      <Body dark="bg">
        <Container emailRule="frame">
          {preview && <div data-email-rule="preview">{preview}</div>}

          <Section emailRule="header" dark="border">
            <Link href={siteIdentity.website} target="_blank" rel="noreferrer" emailRule="site-link" dark="cta-text">
              {siteIdentity.title}
            </Link>
          </Section>

          <Section>
            <Text emailRule="greeting" dark="text-primary">
              {t.format('email.common.greeting', { receiver })}
            </Text>
          </Section>

          <Section>{children}</Section>

          <Section emailRule="footer">
            <Text emailRule="notice" dark="text-muted">
              {t.format('email.common.automaticNotice')}
            </Text>
            <Text emailRule="copyright" dark="text-muted">
              {t.formatRich('email.common.copyright', {
                siteTitle: siteIdentity.title,
                year,
                siteLink: siteLinkRenderer(siteIdentity.website),
              })}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  )
}
