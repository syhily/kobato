import type { ErrorMessageDescriptor, ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { AppLocale } from '@kobato/api/floor/i18n/locales'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession } from '@kobato/server/domains/auth/session-storage'
import type z from 'zod'

import { isZodMessageId, zodIssueParams } from '@kobato/api/contracts/zod-message-ids'
import { getBlogSettingsBundleSync } from '@kobato/server/floor/settings/snapshot'
import { checkMailReady } from '@kobato/server/infra/email/sender'
import { descriptorFor, isUiMessageId, messageDescriptor } from '@kobato/server/infra/http/errors'
import { createServerTranslator } from '@kobato/server/infra/i18n'

export type AuthFlowError = Extract<AuthFlowResult, { type: 'error' }>
export type AuthFlowSuccess = Extract<AuthFlowResult, { type: 'success' }>

export type AuthFlowResult =
  | { type: 'redirect'; to: string; setCookie?: string }
  | { type: 'error'; message: string; descriptor?: ErrorMessageDescriptor; setCookie?: string }
  | { type: 'success'; message: string; descriptor?: ErrorMessageDescriptor; setCookie?: string }

export function authFlowMessage(
  message: string,
  descriptor: ErrorMessageDescriptor | undefined,
  locale: AppLocale,
): string {
  if (descriptor === undefined) {
    return message
  }
  return createServerTranslator(locale).format(descriptor.messageKey, descriptor.params)
}

export function authFlowError(messageKey: UiMessageId, params?: ErrorMessageParams): AuthFlowError {
  const descriptor = descriptorFor(messageKey, params)
  return { type: 'error', message: descriptor.fallbackMessage, descriptor }
}

export function authFlowValidationError(fallbackKey: UiMessageId, issues: readonly z.core.$ZodIssue[]): AuthFlowError {
  const typed = issues.find((issue) => isUiMessageId(issue.message) && !isZodMessageId(issue.message))
  if (typed === undefined) {
    return authFlowError(fallbackKey)
  }
  const descriptor = messageDescriptor(typed.message, zodIssueParams(typed))
  return { type: 'error', message: descriptor.fallbackMessage, descriptor }
}

export function authFlowSuccess(messageKey: UiMessageId, params?: ErrorMessageParams): AuthFlowSuccess {
  const descriptor = descriptorFor(messageKey, params)
  return { type: 'success', message: descriptor.fallbackMessage, descriptor }
}

export interface SigninFlowContext {
  db: Database
  session: BlogSession
  clientAddress: string
  markSessionDirty(): void
}

export function formFieldString(formData: FormData, key: string): string {
  const value = formData.get(key)
  return typeof value === 'string' ? value.trim() : ''
}

export function isMailLoginReady(): boolean {
  const mail = getBlogSettingsBundleSync()?.mail?.mail
  return mail !== undefined && checkMailReady(mail).ready
}
