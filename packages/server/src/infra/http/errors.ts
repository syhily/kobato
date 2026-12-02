import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'

export const DOMAIN_ERROR_CODES = [
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'TOO_MANY_REQUESTS',
  'INTERNAL_SERVER_ERROR',
] as const

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[number]

const DOMAIN_STATUS: Record<DomainErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
}

export function domainStatus(error: DomainError): number {
  return DOMAIN_STATUS[error.code]
}

export type DomainErrorIssue =
  | { message: string; path?: string[]; code?: string }
  | (ErrorMessageDescriptor & { path?: string[]; code?: string })

const DEFAULT_DESCRIPTORS = {
  BAD_REQUEST: { messageKey: 'error.api.badRequest', fallbackMessage: 'Invalid request parameters.' },
  UNAUTHORIZED: { messageKey: 'error.api.unauthorized', fallbackMessage: 'Sign in to continue.' },
  FORBIDDEN: {
    messageKey: 'error.api.forbidden',
    fallbackMessage: 'Insufficient permissions; a higher role is required.',
  },
  NOT_FOUND: { messageKey: 'error.api.notFound', fallbackMessage: 'Resource not found.' },
  CONFLICT: { messageKey: 'error.api.conflict', fallbackMessage: 'The operation conflicts with the current state.' },
  TOO_MANY_REQUESTS: {
    messageKey: 'error.api.rateLimited',
    fallbackMessage: 'Too many requests. Please try again later.',
  },
  INTERNAL_SERVER_ERROR: { messageKey: 'error.api.internal', fallbackMessage: 'Internal server error' },
} as const satisfies Record<DomainErrorCode, ErrorMessageDescriptor>

export class DomainError extends Error {
  readonly code: DomainErrorCode
  readonly issues?: DomainErrorIssue[]
  readonly descriptor?: ErrorMessageDescriptor
  readonly retryable?: boolean

  constructor(
    code: DomainErrorCode,
    message?: string | ErrorMessageDescriptor,
    issues?: DomainErrorIssue[],
    retryable?: boolean,
  ) {
    const descriptor = typeof message === 'string' || message === undefined ? undefined : message
    super(
      descriptor?.fallbackMessage ??
        (typeof message === 'string' ? message : DEFAULT_DESCRIPTORS[code].fallbackMessage),
    )
    this.code = code
    this.issues = issues
    this.retryable = retryable
    this.descriptor = descriptor ?? (message === undefined ? DEFAULT_DESCRIPTORS[code] : undefined)
    this.name = 'DomainError'
  }
}

export interface DomainErrorWire {
  name: string
  code?: string
  message: string
  descriptor?: ErrorMessageDescriptor
  issues?: DomainErrorIssue[]
}

export function domainErrorFromWire(error: DomainErrorWire): DomainError | null {
  if (error.name === 'DomainError' && error.code !== undefined && isDomainErrorCode(error.code)) {
    return new DomainError(error.code, error.descriptor ?? error.message, error.issues)
  }
  return null
}

function isDomainErrorCode(code: string): code is DomainErrorCode {
  return (DOMAIN_ERROR_CODES as readonly string[]).includes(code)
}

export class ActionFailure extends Error {
  readonly descriptor?: ErrorMessageDescriptor
  constructor(
    readonly status: number,
    message: string | ErrorMessageDescriptor,
    readonly issues?: DomainErrorIssue[],
    readonly headers?: HeadersInit,
  ) {
    const descriptor = typeof message === 'string' ? undefined : message
    super(typeof message === 'string' ? message : message.fallbackMessage)
    this.descriptor = descriptor
    this.name = 'ActionFailure'
  }
}

export const ErrorMessages = {
  FORBIDDEN: {
    messageKey: 'error.api.forbidden',
    fallbackMessage: 'Insufficient permissions; a higher role is required.',
  },
  NOT_FOUND: { messageKey: 'error.api.notFound', fallbackMessage: 'Resource not found.' },
  UNAUTHORIZED: { messageKey: 'error.api.unauthorized', fallbackMessage: 'Sign in to continue.' },
  INSUFFICIENT_PERMISSIONS: {
    messageKey: 'error.api.insufficientPermissions',
    fallbackMessage: 'Insufficient permissions',
  },
  INVALID_INPUT: { messageKey: 'error.api.invalidInput', fallbackMessage: 'Invalid input data' },
  INTERNAL_SERVER_ERROR: { messageKey: 'error.api.internal', fallbackMessage: 'Internal server error' },
} as const satisfies Record<string, ErrorMessageDescriptor>
