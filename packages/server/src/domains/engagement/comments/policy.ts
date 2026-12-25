import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { DomainErrorCode } from '@kobato/server/infra/http/errors'

export interface GateFailure {
  code: DomainErrorCode
  descriptor: ErrorMessageDescriptor
}

function failure(code: DomainErrorCode, descriptor: ErrorMessageDescriptor): GateFailure {
  return { code, descriptor }
}

export const OWN_EDIT_GRACE_MS = 30 * 60 * 1000

export type OwnEditDecision = 'silent-edit' | 're-pend'

export function decideInitialPending(approvedCommentCount: number): boolean {
  return approvedCommentCount === 0
}

export function decideOwnEdit(existing: { createAt: Date }, now: number): OwnEditDecision {
  return now - existing.createAt.getTime() < OWN_EDIT_GRACE_MS ? 'silent-edit' : 're-pend'
}

export const MAX_COMMENT_LENGTH = 10_000
export const DEDUPE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000
export const DEDUPE_SAMPLE_LIMIT = 20

export function decideEmailGate(
  loginUser: { email: string } | undefined,
  emailRegistered: boolean,
): GateFailure | null {
  if (loginUser === undefined && emailRegistered) {
    return failure('UNAUTHORIZED', {
      messageKey: 'comments.error.emailRegistered',
    })
  }
  return null
}

export function decideCommenterGate(
  loginUser: { email: string } | undefined,
  commenter: { email: string; role: string | null; isMuted: boolean },
): GateFailure | null {
  if (commenter.role === 'admin') {
    if (loginUser === undefined) {
      return failure('UNAUTHORIZED', {
        messageKey: 'comments.error.adminLoginRequired',
      })
    }
  } else if (loginUser !== undefined && loginUser.email !== commenter.email) {
    return failure('FORBIDDEN', {
      messageKey: 'comments.error.emailMismatch',
    })
  }
  if (commenter.isMuted) {
    return failure('FORBIDDEN', {
      messageKey: 'comments.error.muted',
    })
  }
  return null
}

export function decideContentLengthGate(contentLength: number): GateFailure | null {
  if (contentLength > MAX_COMMENT_LENGTH) {
    return failure('BAD_REQUEST', {
      messageKey: 'comments.error.contentTooLong',
      params: { max: MAX_COMMENT_LENGTH },
    })
  }
  return null
}

export function decideContentGate(input: {
  role: string | null
  contentLength: number
  contentHash: string
  recentContentHashes: string[]
}): GateFailure | null {
  const lengthFailure = decideContentLengthGate(input.contentLength)
  if (lengthFailure !== null) {
    return lengthFailure
  }
  if (input.role !== 'admin' && input.recentContentHashes.includes(input.contentHash)) {
    return failure('CONFLICT', {
      messageKey: 'comments.error.duplicate',
    })
  }
  return null
}
