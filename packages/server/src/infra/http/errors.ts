import type { ErrorIssueWire, ErrorMessageDescriptor, ErrorMessageParams } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'
import type { ServerTranslator } from '@kobato/server/infra/i18n'

import { zodIssueParams } from '@kobato/api/contracts/zod-message-ids'
import { BASE_LOCALE } from '@kobato/api/floor/i18n/locales'
import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { isRecord, typedEntries } from '@kobato/api/floor/utils/type-guards'
import { createServerTranslator } from '@kobato/server/infra/i18n'
import { COMMON_ERROR_STATUSES, ORPCError, ValidationError } from '@orpc/server'
import { HTTPException } from 'hono/http-exception'
import z from 'zod'

const CODE_MESSAGE_IDS = {
  BAD_REQUEST: 'error.api.badRequest',
  UNAUTHORIZED: 'error.api.unauthorized',
  FORBIDDEN: 'error.api.forbidden',
  NOT_FOUND: 'error.api.notFound',
  CONFLICT: 'error.api.conflict',
  TOO_MANY_REQUESTS: 'error.api.rateLimited',
  INTERNAL_SERVER_ERROR: 'error.api.internal',
} as const satisfies Record<string, UiMessageId>

export type DomainErrorCode = keyof typeof CODE_MESSAGE_IDS

export type DomainErrorIssue =
  | { message: string; path?: string[]; code?: string }
  | (ErrorMessageDescriptor & { path?: string[]; code?: string })

function isDomainErrorCode(code: string): code is DomainErrorCode {
  return Object.hasOwn(CODE_MESSAGE_IDS, code)
}

function defaultDescriptor(code: string): ErrorMessageDescriptor {
  return descriptorFor(isDomainErrorCode(code) ? CODE_MESSAGE_IDS[code] : 'error.api.internal')
}

export class DomainError extends Error {
  readonly code: DomainErrorCode
  readonly issues?: DomainErrorIssue[]
  readonly descriptor: ErrorMessageDescriptor
  readonly retryable?: boolean

  constructor(
    code: DomainErrorCode,
    descriptor?: ErrorMessageDescriptor,
    issues?: DomainErrorIssue[],
    retryable?: boolean,
  ) {
    const resolved = descriptor ?? defaultDescriptor(code)
    super(resolved.fallbackMessage)
    this.code = code
    this.issues = issues
    this.retryable = retryable
    this.descriptor = resolved
    this.name = 'DomainError'
  }
}

export interface DomainErrorWire {
  name: string
  code?: string
  message: string
  descriptor?: ErrorMessageDescriptor
  issues?: DomainErrorIssue[]
  retryable?: boolean
}

// Internal worker-thread boundary: retryable guides local retry loops and is never exposed on HTTP WireError.
export function domainErrorFromWire(error: DomainErrorWire): DomainError | null {
  if (error.name === 'DomainError' && error.code !== undefined && isDomainErrorCode(error.code)) {
    return new DomainError(
      error.code,
      error.descriptor ?? rawMessageDescriptor(error.message),
      error.issues,
      error.retryable,
    )
  }
  return null
}

export class ActionFailure extends Error {
  readonly status: number
  readonly issues?: DomainErrorIssue[]
  readonly headers?: HeadersInit
  readonly descriptor: ErrorMessageDescriptor

  constructor(status: number, descriptor: ErrorMessageDescriptor, issues?: DomainErrorIssue[], headers?: HeadersInit) {
    super(descriptor.fallbackMessage)
    this.status = status
    this.issues = issues
    this.headers = headers
    this.descriptor = descriptor
    this.name = 'ActionFailure'
  }
}

const RAW_MESSAGE_KEY = 'error.api.rawMessage'

export function isUiMessageId(value: string): value is UiMessageId {
  return Object.hasOwn(uiMessagesEnUS, value)
}

export function carriesErrorMessageDescriptor(value: unknown): value is { descriptor: ErrorMessageDescriptor } {
  if (typeof value !== 'object' || value === null || !('descriptor' in value)) {
    return false
  }
  const descriptor: unknown = value.descriptor
  return (
    typeof descriptor === 'object' &&
    descriptor !== null &&
    'messageKey' in descriptor &&
    typeof descriptor.messageKey === 'string'
  )
}

export function rawMessageDescriptor(message: string): ErrorMessageDescriptor {
  return { messageKey: RAW_MESSAGE_KEY, params: { message }, fallbackMessage: message }
}

export function descriptorFor(messageKey: UiMessageId, params?: ErrorMessageParams): ErrorMessageDescriptor {
  return {
    messageKey,
    ...(params === undefined ? {} : { params }),
    fallbackMessage: createServerTranslator(BASE_LOCALE).format(messageKey, params),
  }
}

export function messageDescriptor(message: string, params?: ErrorMessageParams): ErrorMessageDescriptor {
  return isUiMessageId(message) ? descriptorFor(message, params) : rawMessageDescriptor(message)
}

function descriptorMessage(descriptor: ErrorMessageDescriptor, translator?: ServerTranslator): string {
  if (translator === undefined || !Object.hasOwn(translator.messages, descriptor.messageKey)) {
    return descriptor.fallbackMessage
  }
  return translator.format(descriptor.messageKey, descriptor.params)
}

function zodIssueToWire(issue: z.core.$ZodIssue, translator?: ServerTranslator): ErrorIssueWire {
  const path = issue.path.map(String)
  const descriptor = messageDescriptor(issue.message, zodIssueParams(issue))
  return {
    ...descriptor,
    message: descriptorMessage(descriptor, translator),
    code: issue.code,
    ...(path.length === 0 ? {} : { path }),
  }
}

export function zodIssuesToWire(issues: readonly z.core.$ZodIssue[], translator?: ServerTranslator): ErrorIssueWire[] {
  return issues.map((issue) => zodIssueToWire(issue, translator))
}

export function zodIssueText(issue: z.core.$ZodIssue): string {
  return messageDescriptor(issue.message, zodIssueParams(issue)).fallbackMessage
}

export function formatWarningDescriptors(
  descriptors: readonly ErrorMessageDescriptor[],
  translator: ServerTranslator,
): string | undefined {
  if (descriptors.length === 0) {
    return undefined
  }
  return descriptors.map((descriptor) => translator.format(descriptor.messageKey, descriptor.params)).join(' ')
}

export function codeForStatus(status: number): keyof typeof COMMON_ERROR_STATUSES {
  const match = typedEntries(COMMON_ERROR_STATUSES).find(([, codeStatus]) => codeStatus === status)
  if (match !== undefined) {
    return match[0]
  }
  return status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'BAD_REQUEST'
}

function isZodIssueShape(value: unknown): value is z.core.$ZodIssue {
  return isRecord(value) && typeof value.code === 'string' && Array.isArray(value.path)
}

export function orpcValidationIssues(
  error: ORPCError<keyof typeof COMMON_ERROR_STATUSES, unknown>,
): readonly z.core.$ZodIssue[] | undefined {
  const { cause, data } = error
  const rawIssues: unknown =
    cause instanceof ValidationError && Array.isArray(cause.issues) && cause.issues.length > 0
      ? cause.issues
      : isRecord(data)
        ? data.issues
        : data
  return Array.isArray(rawIssues) && rawIssues.every(isZodIssueShape) ? rawIssues : undefined
}

export function orpcErrorFromWire(wire: WireError): ORPCError<keyof typeof COMMON_ERROR_STATUSES, unknown> {
  return new ORPCError(wire.code, {
    message: wire.message,
    data: { descriptor: wire.descriptor, ...(wire.issues === undefined ? {} : { issues: wire.issues }) },
  })
}

type KnownError =
  | DomainError
  | ActionFailure
  | HTTPException
  | z.ZodError
  | (ORPCError<keyof typeof COMMON_ERROR_STATUSES, unknown> & { cause: ValidationError })

export function isKnownError(error: unknown): error is KnownError {
  return (
    error instanceof DomainError ||
    error instanceof ActionFailure ||
    error instanceof HTTPException ||
    error instanceof z.ZodError ||
    (error instanceof ORPCError && error.cause instanceof ValidationError)
  )
}

function issueToWire(issue: DomainErrorIssue, translator?: ServerTranslator): ErrorIssueWire {
  const descriptor: ErrorMessageDescriptor = 'messageKey' in issue ? issue : rawMessageDescriptor(issue.message)
  return {
    messageKey: descriptor.messageKey,
    ...(descriptor.params === undefined ? {} : { params: descriptor.params }),
    fallbackMessage: descriptor.fallbackMessage,
    message: descriptorMessage(descriptor, translator),
    ...(issue.code === undefined ? {} : { code: issue.code }),
    ...(issue.path === undefined ? {} : { path: issue.path }),
  }
}

function causeIssues(cause: unknown): DomainErrorIssue[] | undefined {
  if (!Array.isArray(cause)) {
    return undefined
  }
  const items: unknown[] = cause
  const issues: DomainErrorIssue[] = []
  for (const item of items) {
    if (typeof item !== 'object' || item === null || !('message' in item) || typeof item.message !== 'string') {
      issues.push({ message: String(item) })
      continue
    }
    const path = 'path' in item && Array.isArray(item.path) ? item.path.map(String) : undefined
    issues.push({ message: item.message, ...(path === undefined ? {} : { path }) })
  }
  return issues.length === 0 ? undefined : issues
}

function summarize(message: string, issues: ErrorIssueWire[] | undefined, translator: ServerTranslator): string {
  if (issues === undefined || issues.length === 0) {
    return message
  }
  const separator = translator.format('error.api.issueSeparator')
  const parts = issues.map((issue) => {
    const text = issue.message
    const path = issue.path?.join('.')
    return path === undefined || path === ''
      ? text
      : translator.format('error.api.issueWithPath', { path, message: text })
  })
  return translator.format('error.api.summary', { message, issues: parts.join(separator) })
}

export interface WireError {
  status: number
  code: keyof typeof COMMON_ERROR_STATUSES
  message: string
  descriptor: ErrorMessageDescriptor
  issues?: ErrorIssueWire[]
  headers?: HeadersInit
}

export function descriptorWireError(
  status: number,
  code: keyof typeof COMMON_ERROR_STATUSES,
  descriptor: ErrorMessageDescriptor,
  translator: ServerTranslator,
  issues?: ErrorIssueWire[],
  headers?: HeadersInit,
): WireError {
  return {
    status,
    code,
    message: summarize(descriptorMessage(descriptor, translator), issues, translator),
    descriptor,
    ...(issues === undefined ? {} : { issues }),
    ...(headers === undefined ? {} : { headers }),
  }
}

export function toWireError(error: unknown, translator: ServerTranslator): WireError {
  if (error instanceof DomainError || error instanceof ActionFailure) {
    const issues = error.issues?.map((issue) => issueToWire(issue, translator))
    const status = error instanceof ActionFailure ? error.status : COMMON_ERROR_STATUSES[error.code]
    const code = error instanceof ActionFailure ? codeForStatus(error.status) : error.code
    return descriptorWireError(
      status,
      code,
      error.descriptor,
      translator,
      issues,
      error instanceof ActionFailure ? error.headers : undefined,
    )
  }

  if (error instanceof HTTPException) {
    const descriptor = carriesErrorMessageDescriptor(error) ? error.descriptor : rawMessageDescriptor(error.message)
    const issues = causeIssues(error.cause)?.map((issue) => issueToWire(issue, translator))
    return descriptorWireError(error.status, codeForStatus(error.status), descriptor, translator, issues)
  }

  if (error instanceof z.ZodError) {
    return descriptorWireError(
      400,
      'BAD_REQUEST',
      descriptorFor('error.api.invalidInput'),
      translator,
      zodIssuesToWire(error.issues, translator),
    )
  }

  if (isKnownError(error) && error instanceof ORPCError) {
    const issues = orpcValidationIssues(error)
    if (issues !== undefined) {
      return descriptorWireError(
        400,
        'BAD_REQUEST',
        descriptorFor('error.api.invalidInput'),
        translator,
        zodIssuesToWire(issues, translator),
      )
    }
  }

  return descriptorWireError(500, 'INTERNAL_SERVER_ERROR', descriptorFor('error.api.internal'), translator)
}
