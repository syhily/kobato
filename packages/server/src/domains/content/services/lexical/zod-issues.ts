import type { ErrorIssueWire } from '@kobato/api/contracts/primitives'

import z from 'zod'

import { zodIssuesToWire } from '../../../../infra/http/errors'

export function extractZodIssues(error: unknown): ErrorIssueWire[] | undefined {
  if (!(error instanceof z.ZodError)) {
    return undefined
  }
  return zodIssuesToWire(error.issues)
}
