import type { ErrorMessageDescriptor, ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession } from '@kobato/server/domains/identity/types'
import type z from 'zod'

import { isZodMessageId, zodIssueParams } from '@kobato/api/contracts/zod-message-ids'
import { checkMailReady } from '@kobato/server/infra/email/sender'
import { descriptorFor, isUiMessageId, messageDescriptor, englishTextFor } from '@kobato/server/infra/http/errors'

export type AuthFlowResult =
  | { type: 'redirect'; to: string; setCookie?: string }
  | { type: 'error'; message: string; descriptor?: ErrorMessageDescriptor; setCookie?: string }
  | { type: 'success'; message: string; descriptor?: ErrorMessageDescriptor; setCookie?: string }

export type AuthFlowError = Extract<AuthFlowResult, { type: 'error' }>
type AuthFlowSuccess = Extract<AuthFlowResult, { type: 'success' }>

export interface AuthFlowContext {
  db: Database
  settings: BlogSettingsBundle | null
  session: BlogSession
  clientAddress: string
  request: Request
}

export function authFlowError(messageKey: UiMessageId, params?: ErrorMessageParams): AuthFlowError {
  const descriptor = descriptorFor(messageKey, params)
  return { type: 'error', message: englishTextFor(descriptor), descriptor }
}

export function authFlowValidationError(fallbackKey: UiMessageId, issues: readonly z.core.$ZodIssue[]): AuthFlowError {
  const typed = issues.find((issue) => isUiMessageId(issue.message) && !isZodMessageId(issue.message))
  if (typed === undefined) {
    return authFlowError(fallbackKey)
  }
  const descriptor = messageDescriptor(typed.message, zodIssueParams(typed))
  return { type: 'error', message: englishTextFor(descriptor), descriptor }
}

export function authFlowSuccess(messageKey: UiMessageId, params?: ErrorMessageParams): AuthFlowSuccess {
  const descriptor = descriptorFor(messageKey, params)
  return { type: 'success', message: englishTextFor(descriptor), descriptor }
}

export function isMailLoginReady(settings: BlogSettingsBundle | null | undefined): boolean {
  const mail = settings?.mail?.mail
  return mail !== undefined && checkMailReady(mail, { locale: settings?.siteIdentity?.locale }).ready
}
