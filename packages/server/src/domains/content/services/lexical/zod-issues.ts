import type { ErrorIssueWire } from '@kobato/api/contracts/primitives'

import { zodIssuesToWire } from '@kobato/server/infra/http/errors'
import z from 'zod'

export function extractZodIssues(error: unknown): ErrorIssueWire[] | undefined {
  if (!(error instanceof z.ZodError)) {
    return undefined
  }
  return zodIssuesToWire(error.issues)
}
