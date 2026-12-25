import type { CatalogScope } from '@kobato/api/floor/i18n/catalog-scope'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'

import { TYPE, parse, type MessageFormatElement } from '@formatjs/icu-messageformat-parser'
import { isPublicMessageKey } from '@kobato/api/floor/i18n/catalog-scope'
import { BASE_LOCALE, SUPPORTED_LOCALES } from '@kobato/api/floor/i18n/locales'
import { uiMessagesEnUS, type UiMessages } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { account as zhCNAccount } from '@kobato/api/floor/i18n/messages/ui/zh-CN/account'
import { adminShell as zhCNAdminShell } from '@kobato/api/floor/i18n/messages/ui/zh-CN/admin-shell'
import { audit as zhCNAudit } from '@kobato/api/floor/i18n/messages/ui/zh-CN/audit'
import { auth as zhCNAuth } from '@kobato/api/floor/i18n/messages/ui/zh-CN/auth'
import { comments as zhCNComments } from '@kobato/api/floor/i18n/messages/ui/zh-CN/comments'
import { common as zhCNCommon } from '@kobato/api/floor/i18n/messages/ui/zh-CN/common'
import { content as zhCNContent } from '@kobato/api/floor/i18n/messages/ui/zh-CN/content'
import { editor as zhCNEditor } from '@kobato/api/floor/i18n/messages/ui/zh-CN/editor'
import { engagement as zhCNEngagement } from '@kobato/api/floor/i18n/messages/ui/zh-CN/engagement'
import { errorsValidation as zhCNErrorsValidation } from '@kobato/api/floor/i18n/messages/ui/zh-CN/errors-validation'
import { media as zhCNMedia } from '@kobato/api/floor/i18n/messages/ui/zh-CN/media'
import { notifications as zhCNNotifications } from '@kobato/api/floor/i18n/messages/ui/zh-CN/notifications'
import { publicSite as zhCNPublicSite } from '@kobato/api/floor/i18n/messages/ui/zh-CN/public'
import { generalSettings as zhCNGeneralSettings } from '@kobato/api/floor/i18n/messages/ui/zh-CN/settings-general'
import { securitySettings as zhCNSecuritySettings } from '@kobato/api/floor/i18n/messages/ui/zh-CN/settings-security'
import { storage as zhCNStorage } from '@kobato/api/floor/i18n/messages/ui/zh-CN/storage'
import { account as zhHKAccount } from '@kobato/api/floor/i18n/messages/ui/zh-HK/account'
import { adminShell as zhHKAdminShell } from '@kobato/api/floor/i18n/messages/ui/zh-HK/admin-shell'
import { audit as zhHKAudit } from '@kobato/api/floor/i18n/messages/ui/zh-HK/audit'
import { auth as zhHKAuth } from '@kobato/api/floor/i18n/messages/ui/zh-HK/auth'
import { comments as zhHKComments } from '@kobato/api/floor/i18n/messages/ui/zh-HK/comments'
import { common as zhHKCommon } from '@kobato/api/floor/i18n/messages/ui/zh-HK/common'
import { content as zhHKContent } from '@kobato/api/floor/i18n/messages/ui/zh-HK/content'
import { editor as zhHKEditor } from '@kobato/api/floor/i18n/messages/ui/zh-HK/editor'
import { engagement as zhHKEngagement } from '@kobato/api/floor/i18n/messages/ui/zh-HK/engagement'
import { errorsValidation as zhHKErrorsValidation } from '@kobato/api/floor/i18n/messages/ui/zh-HK/errors-validation'
import { media as zhHKMedia } from '@kobato/api/floor/i18n/messages/ui/zh-HK/media'
import { notifications as zhHKNotifications } from '@kobato/api/floor/i18n/messages/ui/zh-HK/notifications'
import { publicSite as zhHKPublicSite } from '@kobato/api/floor/i18n/messages/ui/zh-HK/public'
import { generalSettings as zhHKGeneralSettings } from '@kobato/api/floor/i18n/messages/ui/zh-HK/settings-general'
import { securitySettings as zhHKSecuritySettings } from '@kobato/api/floor/i18n/messages/ui/zh-HK/settings-security'
import { storage as zhHKStorage } from '@kobato/api/floor/i18n/messages/ui/zh-HK/storage'
import { account as zhTWAccount } from '@kobato/api/floor/i18n/messages/ui/zh-TW/account'
import { adminShell as zhTWAdminShell } from '@kobato/api/floor/i18n/messages/ui/zh-TW/admin-shell'
import { audit as zhTWAudit } from '@kobato/api/floor/i18n/messages/ui/zh-TW/audit'
import { auth as zhTWAuth } from '@kobato/api/floor/i18n/messages/ui/zh-TW/auth'
import { comments as zhTWComments } from '@kobato/api/floor/i18n/messages/ui/zh-TW/comments'
import { common as zhTWCommon } from '@kobato/api/floor/i18n/messages/ui/zh-TW/common'
import { content as zhTWContent } from '@kobato/api/floor/i18n/messages/ui/zh-TW/content'
import { editor as zhTWEditor } from '@kobato/api/floor/i18n/messages/ui/zh-TW/editor'
import { engagement as zhTWEngagement } from '@kobato/api/floor/i18n/messages/ui/zh-TW/engagement'
import { errorsValidation as zhTWErrorsValidation } from '@kobato/api/floor/i18n/messages/ui/zh-TW/errors-validation'
import { media as zhTWMedia } from '@kobato/api/floor/i18n/messages/ui/zh-TW/media'
import { notifications as zhTWNotifications } from '@kobato/api/floor/i18n/messages/ui/zh-TW/notifications'
import { publicSite as zhTWPublicSite } from '@kobato/api/floor/i18n/messages/ui/zh-TW/public'
import { generalSettings as zhTWGeneralSettings } from '@kobato/api/floor/i18n/messages/ui/zh-TW/settings-general'
import { securitySettings as zhTWSecuritySettings } from '@kobato/api/floor/i18n/messages/ui/zh-TW/settings-security'
import { storage as zhTWStorage } from '@kobato/api/floor/i18n/messages/ui/zh-TW/storage'

const uiMessagesZhHK = {
  ...zhHKCommon,
  ...zhHKAuth,
  ...zhHKAccount,
  ...zhHKComments,
  ...zhHKContent,
  ...zhHKMedia,
  ...zhHKEngagement,
  ...zhHKStorage,
  ...zhHKSecuritySettings,
  ...zhHKGeneralSettings,
  ...zhHKEditor,
  ...zhHKAudit,
  ...zhHKAdminShell,
  ...zhHKPublicSite,
  ...zhHKErrorsValidation,
  ...zhHKNotifications,
} as const satisfies UiMessages

const uiMessagesZhTW = {
  ...zhTWCommon,
  ...zhTWAuth,
  ...zhTWAccount,
  ...zhTWComments,
  ...zhTWContent,
  ...zhTWMedia,
  ...zhTWEngagement,
  ...zhTWStorage,
  ...zhTWSecuritySettings,
  ...zhTWGeneralSettings,
  ...zhTWEditor,
  ...zhTWAudit,
  ...zhTWAdminShell,
  ...zhTWPublicSite,
  ...zhTWErrorsValidation,
  ...zhTWNotifications,
} as const satisfies UiMessages

const uiMessagesZhCN = {
  ...zhCNCommon,
  ...zhCNAuth,
  ...zhCNAccount,
  ...zhCNComments,
  ...zhCNContent,
  ...zhCNMedia,
  ...zhCNEngagement,
  ...zhCNStorage,
  ...zhCNSecuritySettings,
  ...zhCNGeneralSettings,
  ...zhCNEditor,
  ...zhCNAudit,
  ...zhCNAdminShell,
  ...zhCNPublicSite,
  ...zhCNErrorsValidation,
  ...zhCNNotifications,
} as const satisfies UiMessages

export type CatalogNamespace = 'ui' | 'server'

const UI_CATALOGS = {
  'en-US': uiMessagesEnUS,
  'zh-HK': uiMessagesZhHK,
  'zh-TW': uiMessagesZhTW,
  'zh-CN': uiMessagesZhCN,
} as const satisfies Record<AppLocale, UiMessages>

export type ScopedUiMessages = Readonly<Record<string, string>>

const SCOPE_CACHED_UI_CATALOGS = new Map<string, ScopedUiMessages>()

export function uiMessagesForScope(locale: AppLocale, scope: 'workspace'): UiMessages
export function uiMessagesForScope(locale: AppLocale, scope: CatalogScope): ScopedUiMessages
export function uiMessagesForScope(locale: AppLocale, scope: CatalogScope): ScopedUiMessages {
  const cacheKey = `${locale}:${scope}`
  const cached = SCOPE_CACHED_UI_CATALOGS.get(cacheKey)
  if (cached !== undefined) {
    return cached
  }
  const full: Record<string, string> =
    locale === BASE_LOCALE ? uiMessagesEnUS : { ...uiMessagesEnUS, ...UI_CATALOGS[locale] }
  const value: Record<string, string> =
    scope === 'public' ? Object.fromEntries(Object.entries(full).filter(([key]) => isPublicMessageKey(key))) : full
  Object.freeze(value)
  SCOPE_CACHED_UI_CATALOGS.set(cacheKey, value)
  return value
}

export function uiMessagesFor(locale: AppLocale): UiMessages {
  return uiMessagesForScope(locale, 'workspace')
}

export interface CatalogIssue {
  namespace: CatalogNamespace
  locale: AppLocale
  key: string
  reason: string
}

export class CatalogValidationError extends Error {
  readonly issues: readonly CatalogIssue[]

  constructor(issues: readonly CatalogIssue[]) {
    super(`i18n catalogs are invalid (${issues.length} issue${issues.length === 1 ? '' : 's'})`)
    this.name = 'CatalogValidationError'
    this.issues = issues
  }
}

type ArgumentKind = 'plain' | 'number' | 'date' | 'time' | 'plural' | 'selectordinal' | 'select' | 'tag'

interface ArgumentShape {
  kind: ArgumentKind
  options: string[]
}

interface MessageShape {
  args: Map<string, ArgumentShape>
}

function describeMessage(message: string): MessageShape {
  const args = new Map<string, ArgumentShape>()
  const visit = (elements: MessageFormatElement[]): void => {
    for (const element of elements) {
      switch (element.type) {
        case TYPE.argument:
          args.set(element.value, { kind: 'plain', options: [] })
          break
        case TYPE.number:
          args.set(element.value, { kind: 'number', options: [] })
          break
        case TYPE.date:
          args.set(element.value, { kind: 'date', options: [] })
          break
        case TYPE.time:
          args.set(element.value, { kind: 'time', options: [] })
          break
        case TYPE.tag:
          args.set(element.value, { kind: 'tag', options: [] })
          visit(element.children)
          break
        case TYPE.select: {
          args.set(element.value, { kind: 'select', options: Object.keys(element.options) })
          for (const option of Object.values(element.options)) {
            visit(option.value)
          }
          break
        }
        case TYPE.plural: {
          const kind: ArgumentKind = element.pluralType === 'ordinal' ? 'selectordinal' : 'plural'
          args.set(element.value, { kind, options: Object.keys(element.options) })
          for (const option of Object.values(element.options)) {
            visit(option.value)
          }
          break
        }
        case TYPE.literal:
        case TYPE.pound:
          break
      }
    }
  }
  visit(parse(message))
  return { args }
}

function allowedPluralCategories(locale: AppLocale, ordinal: boolean): string[] {
  const rules = new Intl.PluralRules(locale, ordinal ? { type: 'ordinal' } : { type: 'cardinal' })
  return [...rules.resolvedOptions().pluralCategories]
}

function compareShapes(
  key: string,
  namespace: CatalogNamespace,
  locale: AppLocale,
  base: MessageShape,
  target: MessageShape,
  issues: CatalogIssue[],
): void {
  const fail = (reason: string): void => {
    issues.push({ namespace, locale, key, reason })
  }

  for (const [name, baseArg] of base.args) {
    const targetArg = target.args.get(name)
    if (targetArg === undefined) {
      fail(`missing argument \`{${name}}\``)
      continue
    }
    if (targetArg.kind !== baseArg.kind) {
      fail(`argument \`{${name}}\` is ${targetArg.kind} but the baseline uses ${baseArg.kind}`)
      continue
    }
    if (baseArg.kind === 'select') {
      const missing = baseArg.options.filter((option) => !targetArg.options.includes(option))
      if (missing.length > 0) {
        fail(`select \`{${name}}\` does not cover ${missing.join(', ')}`)
      }
    }
  }

  for (const name of target.args.keys()) {
    if (!base.args.has(name)) {
      fail(`extra argument \`{${name}}\` is not in the baseline`)
    }
  }
}

function checkLocaleRules(
  key: string,
  namespace: CatalogNamespace,
  locale: AppLocale,
  shape: MessageShape,
  issues: CatalogIssue[],
): void {
  for (const [name, arg] of shape.args) {
    if (arg.kind !== 'plural' && arg.kind !== 'selectordinal') {
      continue
    }
    const allowed = allowedPluralCategories(locale, arg.kind === 'selectordinal')
    const invalid = arg.options.filter(
      (option) => option !== 'other' && !option.startsWith('=') && !allowed.includes(option),
    )
    if (invalid.length > 0) {
      issues.push({
        namespace,
        locale,
        key,
        reason: `plural \`{${name}}\` uses ${invalid.join(', ')} — ${locale} only has ${allowed.join(', ')}`,
      })
    }
  }
}

function parseShape(
  key: string,
  namespace: CatalogNamespace,
  locale: AppLocale,
  message: string,
  issues: CatalogIssue[],
): MessageShape | null {
  try {
    return describeMessage(message)
  } catch (error) {
    issues.push({
      namespace,
      locale,
      key,
      reason: `unparseable ICU: ${error instanceof Error ? error.message : String(error)}`,
    })
    return null
  }
}

export interface MessageCatalogSource {
  namespace: CatalogNamespace
  base: Record<string, string>
  catalogs: Record<AppLocale, Record<string, string>>
}

export function collectMessageCatalogIssues(source: MessageCatalogSource): CatalogIssue[] {
  const { namespace, base: baseMessages, catalogs } = source
  const issues: CatalogIssue[] = []
  const baseShapes = new Map<string, MessageShape>()

  for (const locale of SUPPORTED_LOCALES) {
    const messages = catalogs[locale]
    for (const key of Object.keys(baseMessages)) {
      if (!Object.hasOwn(messages, key)) {
        issues.push({ namespace, locale, key, reason: 'missing key' })
      }
    }
    for (const key of Object.keys(messages)) {
      if (!Object.hasOwn(baseMessages, key)) {
        issues.push({ namespace, locale, key, reason: 'key is not in the English baseline' })
        continue
      }
      const shape = parseShape(key, namespace, locale, messages[key], issues)
      if (shape === null) {
        continue
      }
      checkLocaleRules(key, namespace, locale, shape, issues)
      if (locale === BASE_LOCALE) {
        baseShapes.set(key, shape)
        continue
      }
      const baseShape = baseShapes.get(key)
      if (baseShape !== undefined) {
        compareShapes(key, namespace, locale, baseShape, shape, issues)
      }
    }
  }

  return issues
}
