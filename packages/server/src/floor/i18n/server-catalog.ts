import type { CatalogIssue } from '@kobato/api/floor/i18n/catalog'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { UiMessages } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { ServerMessages } from '@kobato/server/floor/i18n/messages/server/en-US'

import { CatalogValidationError, collectMessageCatalogIssues, uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { BASE_LOCALE } from '@kobato/api/floor/i18n/locales'
import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { uiMessagesZhCN } from '@kobato/api/floor/i18n/messages/ui/zh-CN'
import { uiMessagesZhHK } from '@kobato/api/floor/i18n/messages/ui/zh-HK'
import { uiMessagesZhTW } from '@kobato/api/floor/i18n/messages/ui/zh-TW'
import { serverMessagesEnUS } from '@kobato/server/floor/i18n/messages/server/en-US'
import { serverMessagesZhCN } from '@kobato/server/floor/i18n/messages/server/zh-CN'
import { serverMessagesZhHK } from '@kobato/server/floor/i18n/messages/server/zh-HK'
import { serverMessagesZhTW } from '@kobato/server/floor/i18n/messages/server/zh-TW'

export interface MessageCatalogs {
  locale: AppLocale
  ui: UiMessages
  server: ServerMessages
}

const UI_CATALOGS = {
  'en-US': uiMessagesEnUS,
  'zh-HK': uiMessagesZhHK,
  'zh-TW': uiMessagesZhTW,
  'zh-CN': uiMessagesZhCN,
} as const satisfies Record<AppLocale, UiMessages>

const SERVER_CATALOGS = {
  'en-US': serverMessagesEnUS,
  'zh-HK': serverMessagesZhHK,
  'zh-TW': serverMessagesZhTW,
  'zh-CN': serverMessagesZhCN,
} as const satisfies Record<AppLocale, ServerMessages>

export function serverMessagesFor(locale: AppLocale): ServerMessages {
  if (locale === BASE_LOCALE) {
    return serverMessagesEnUS
  }
  return { ...serverMessagesEnUS, ...SERVER_CATALOGS[locale] }
}

export function messageCatalogsFor(locale: AppLocale): MessageCatalogs {
  return { locale, ui: uiMessagesFor(locale), server: serverMessagesFor(locale) }
}

export function collectCatalogIssues(): CatalogIssue[] {
  return [
    ...collectMessageCatalogIssues({ namespace: 'ui', base: uiMessagesEnUS, catalogs: UI_CATALOGS }),
    ...collectMessageCatalogIssues({ namespace: 'server', base: serverMessagesEnUS, catalogs: SERVER_CATALOGS }),
  ]
}

export function assertCatalogsValid(): void {
  const issues = collectCatalogIssues()
  if (issues.length > 0) {
    throw new CatalogValidationError(issues)
  }
}
