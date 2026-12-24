import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { CSSProperties, ReactElement, ReactNode } from 'react'

import { EMAIL_STYLESHEET } from '@kobato/server/infra/email/templates/styles/email.css'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

type StyledProps = {
  style?: CSSProperties
  emailRule?: EmailRuleName
  dark?: EmailDarkName | readonly EmailDarkName[]
  className?: string
  children?: ReactNode
}

const EMAIL_RULES = [
  'body',
  'container',
  'section',
  'text',
  'hr',
  'frame',
  'preview',
  'header',
  'site-link',
  'greeting',
  'footer',
  'notice',
  'copyright',
  'footer-link',
  'title',
  'copy',
  'muted-note',
  'card-copy',
  'context-link',
  'label',
  'card',
  'card-alt',
  'content',
  'cta-pad',
  'cta',
  'history-note',
  'ignore-note',
  'reset-link',
  'link-note',
  'expire-note',
  'otp',
  'admin-row-first',
  'admin-row-first-last',
  'admin-row',
  'admin-row-last',
  'admin-footer-note',
] as const
export type EmailRuleName = (typeof EMAIL_RULES)[number]

const EMAIL_DARK_NAMES = [
  'bg',
  'text-primary',
  'text-secondary',
  'text-muted',
  'card',
  'card-alt',
  'border',
  'cta',
  'cta-text',
] as const
export type EmailDarkName = (typeof EMAIL_DARK_NAMES)[number]

function ruleDeclarations(stylesheet: string, rule: EmailRuleName): string {
  const selector = `[data-email-rule='${rule}']`
  const selectorAt = stylesheet.indexOf(selector)
  const openAt = selectorAt === -1 ? -1 : stylesheet.indexOf('{', selectorAt + selector.length)
  const closeAt = openAt === -1 ? -1 : stylesheet.indexOf('}', openAt + 1)
  if (selectorAt === -1 || openAt === -1 || closeAt === -1) {
    throw new Error(`email stylesheet is missing a brace-closed ${selector} rule`)
  }
  return stylesheet.slice(openAt + 1, closeAt).trim()
}

function assertDarkRules(stylesheet: string): void {
  for (const name of EMAIL_DARK_NAMES) {
    if (!stylesheet.includes(`[data-email-dark~='${name}']`)) {
      throw new Error(`email stylesheet is missing the dark-mode rule for "${name}"`)
    }
  }
}

function darkModeBlock(stylesheet: string): string {
  const selector = '@media (prefers-color-scheme: dark)'
  const start = stylesheet.indexOf(selector)
  if (start === -1) {
    throw new Error('email stylesheet is missing the dark-mode media block')
  }
  let depth = 0
  for (let index = start; index < stylesheet.length; index++) {
    if (stylesheet[index] === '{') {
      depth++
    } else if (stylesheet[index] === '}') {
      depth--
      if (depth === 0) {
        return stylesheet.slice(start, index + 1)
      }
    }
  }
  throw new Error('email stylesheet dark-mode media block is not brace-closed')
}

const EMAIL_RULE_DECLARATIONS: Record<string, string> = Object.fromEntries(
  EMAIL_RULES.map((name) => [name, ruleDeclarations(EMAIL_STYLESHEET, name)]),
)

assertDarkRules(EMAIL_STYLESHEET)

const DARK_MODE_CSS = darkModeBlock(EMAIL_STYLESHEET)

const MARKER_ATTRIBUTE = 'data-email-rule'
const RULE_OPENING_TAG = new RegExp(
  `<([a-z]+)((?:[^>"]|"[^"]*")*?) ${MARKER_ATTRIBUTE}="([a-z0-9 -]+)"((?:[^>"]|"[^"]*")*?)>`,
  'g',
)
const STYLE_ATTRIBUTE = / style="([^"]*)"/

function splitDeclarations(css: string): [string, string][] {
  const parts: string[] = []
  for (const piece of css.split(';')) {
    const last = parts.at(-1)
    if (last !== undefined && /&(#x?[0-9a-fA-F]*|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*)?$/.test(last)) {
      parts[parts.length - 1] = `${last};${piece}`
    } else {
      parts.push(piece)
    }
  }
  const entries: [string, string][] = []
  for (const declaration of parts) {
    const colon = declaration.indexOf(':')
    if (colon === -1) {
      continue
    }
    entries.push([declaration.slice(0, colon), declaration.slice(colon + 1)])
  }
  return entries
}

function unescapeStyleValue(value: string): string {
  return value.replace(/&(?:amp|quot|#x27|lt|gt);/g, (entity) =>
    entity === '&amp;' ? '&' : entity === '&quot;' ? '"' : entity === '&#x27;' ? "'" : entity === '&lt;' ? '<' : '>',
  )
}

function escapeStyleValue(css: string): string {
  return css.replace(/[&<>"']/g, (char) =>
    char === '&' ? '&amp;' : char === '<' ? '&lt;' : char === '>' ? '&gt;' : char === '"' ? '&quot;' : '&#x27;',
  )
}

function mergeDeclarations(layers: string[]): string {
  const merged = new Map<string, string>()
  for (const layer of layers) {
    for (const [name, value] of splitDeclarations(layer)) {
      merged.set(name, value)
    }
  }
  return [...merged].map(([name, value]) => `${name}:${value}`).join(';')
}

function inlineRuleStyles(markup: string): string {
  const inlined = markup.replace(
    RULE_OPENING_TAG,
    (tag, element: string, before: string, rules: string, after: string) => {
      const names = rules.split(' ').filter((name) => name !== '')
      for (const name of names) {
        if (!EMAIL_RULES.some((candidate) => candidate === name)) {
          throw new Error(`rendered email carries an unknown ${MARKER_ATTRIBUTE} marker: ${name}`)
        }
      }
      const attrs = `${before}${after}`
      const current = STYLE_ATTRIBUTE.exec(attrs)
      const layers = names.map((name) => EMAIL_RULE_DECLARATIONS[name])
      if (current !== null) {
        layers.push(unescapeStyleValue(current[1] ?? ''))
      }
      const declarations = escapeStyleValue(mergeDeclarations(layers))
      const next =
        current === null
          ? ` style="${declarations}"${attrs}`
          : attrs.replace(STYLE_ATTRIBUTE, ` style="${declarations}"`)
      return `<${element}${next}>`
    },
  )
  if (inlined.includes(MARKER_ATTRIBUTE)) {
    throw new Error(`a ${MARKER_ATTRIBUTE} marker survived email rule inlining`)
  }
  return inlined
}

export function render(element: ReactElement): string {
  return `<!DOCTYPE html>${inlineRuleStyles(renderToStaticMarkup(element))}`
}

function darkAttribute(dark: EmailDarkName | readonly EmailDarkName[] | undefined): string | undefined {
  if (dark === undefined) {
    return undefined
  }
  return typeof dark === 'string' ? dark : dark.join(' ')
}

export function Html({ lang, children }: { lang: AppLocale; children?: ReactNode }) {
  return (
    <html lang={lang}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width" />
        <meta name="x-apple-disable-message-reformatting" />
        <meta name="color-scheme" content="light dark" />
        {createElement('style', { dangerouslySetInnerHTML: { __html: DARK_MODE_CSS } })}
      </head>
      {children}
    </html>
  )
}

export function Body({ dark, className, children }: Pick<StyledProps, 'dark' | 'className' | 'children'>) {
  return (
    <body data-email-rule="body" data-email-dark={darkAttribute(dark)} className={className}>
      {children}
    </body>
  )
}

export function Container({ emailRule, dark, className, children }: Omit<StyledProps, 'style'>) {
  const rules = emailRule === undefined ? 'container' : `container ${emailRule}`
  return (
    <div data-email-rule={rules} data-email-dark={darkAttribute(dark)} className={className}>
      {children}
    </div>
  )
}

export function Section({ emailRule, dark, className, children }: Omit<StyledProps, 'style'>) {
  const rules = emailRule === undefined ? 'section' : `section ${emailRule}`
  return (
    <div data-email-rule={rules} data-email-dark={darkAttribute(dark)} className={className}>
      {children}
    </div>
  )
}

export function Text({ emailRule, dark, style, className, children }: StyledProps) {
  const rules = emailRule === undefined ? 'text' : `text ${emailRule}`
  return (
    <p data-email-rule={rules} data-email-dark={darkAttribute(dark)} style={style} className={className}>
      {children}
    </p>
  )
}

type LinkProps = {
  href: string
  target?: string
  rel?: string
  emailRule?: EmailRuleName
  dark?: EmailDarkName | readonly EmailDarkName[]
  style?: CSSProperties
  className?: string
  children?: ReactNode
}
export function Link({ href, target, rel, emailRule, dark, style, className, children }: LinkProps) {
  return (
    <a
      href={href}
      target={target}
      rel={rel}
      data-email-rule={emailRule}
      data-email-dark={darkAttribute(dark)}
      style={style}
      className={className}
    >
      {children}
    </a>
  )
}

export function Hr({ dark, className }: Omit<StyledProps, 'emailRule' | 'style' | 'children'>) {
  return <hr data-email-rule="hr" data-email-dark={darkAttribute(dark)} className={className} />
}
