import { account } from '@kobato/api/floor/i18n/baseline/en-US/account'
import { adminShell } from '@kobato/api/floor/i18n/baseline/en-US/admin-shell'
import { audit } from '@kobato/api/floor/i18n/baseline/en-US/audit'
import { auth } from '@kobato/api/floor/i18n/baseline/en-US/auth'
import { comments } from '@kobato/api/floor/i18n/baseline/en-US/comments'
import { common } from '@kobato/api/floor/i18n/baseline/en-US/common'
import { content } from '@kobato/api/floor/i18n/baseline/en-US/content'
import { editor } from '@kobato/api/floor/i18n/baseline/en-US/editor'
import { engagement } from '@kobato/api/floor/i18n/baseline/en-US/engagement'
import { errorsValidation } from '@kobato/api/floor/i18n/baseline/en-US/errors-validation'
import { media } from '@kobato/api/floor/i18n/baseline/en-US/media'
import { notifications } from '@kobato/api/floor/i18n/baseline/en-US/notifications'
import { publicSite } from '@kobato/api/floor/i18n/baseline/en-US/public'
import { generalSettings } from '@kobato/api/floor/i18n/baseline/en-US/settings-general'
import { securitySettings } from '@kobato/api/floor/i18n/baseline/en-US/settings-security'
import { storage } from '@kobato/api/floor/i18n/baseline/en-US/storage'

export const uiMessagesEnUS = {
  ...common,
  ...auth,
  ...account,
  ...comments,
  ...content,
  ...media,
  ...engagement,
  ...storage,
  ...securitySettings,
  ...generalSettings,
  ...editor,
  ...audit,
  ...adminShell,
  ...publicSite,
  ...errorsValidation,
  ...notifications,
} as const

export type UiMessageId = keyof typeof uiMessagesEnUS

export type UiMessages = Record<UiMessageId, string>
