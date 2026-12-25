import type { AuthFlowOutput } from '@kobato/api/contracts/account/auth'
import type { ErrorMessageDescriptor, ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { BlogSettingsBundle } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { BlogSession } from '@kobato/server/domains/identity/types'
import type z from 'zod'

import { isZodMessageId, zodIssueParams } from '@kobato/api/contracts/zod-message-ids'
import { checkMailReady } from '@kobato/server/infra/email/sender'
import { descriptorFor, isUiMessageId, messageDescriptor, englishTextFor } from '@kobato/server/infra/http/errors'

export type AuthFlowError = Extract<AuthFlowOutput, { type: 'error' }>
export type AuthFlowSuccess = Extract<AuthFlowOutput, { type: 'success' }>

export interface AuthFlowContext {
  db: Database
  settings: BlogSettingsBundle | null
  session: BlogSession
  clientAddress: string
  request: Request
  rateLimits: import('@kobato/server/infra/rate-limit').RateLimiterRegistry
  mail: import('@kobato/server/infra/runtime').AppRuntime['mail']
}

export function authFlowError(messageKey: UiMessageId, params?: ErrorMessageParams): AuthFlowError {
  const descriptor = descriptorFor(messageKey, params)
  return { type: 'error', message: englishTextFor(descriptor), descriptor }
}

export function authFlowDescriptorError(descriptor: ErrorMessageDescriptor): AuthFlowError {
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

export async function anyAuthRateLimitExceeded(limits: readonly Promise<{ exceeded: boolean }>[]): Promise<boolean> {
  const results = await Promise.all(limits)
  return results.some((result) => result.exceeded)
}

export function isMailLoginReady(settings: BlogSettingsBundle | null | undefined): boolean {
  const mail = settings?.mail?.mail
  return mail !== undefined && checkMailReady(mail, { locale: settings?.siteIdentity?.locale }).ready
}

export function signinPageRedirectUrl(redirectTo: string, options?: { action?: string; error?: string }): string {
  const params = new URLSearchParams()
  if (options?.action !== undefined) {
    params.set('action', options.action)
  }
  params.set('redirect_to', redirectTo)
  if (options?.error !== undefined) {
    params.set('error', options.error)
  }
  return `/admin/signin?${params.toString()}`
}
