import { describe, expect, it } from 'vitest'

import { authValidationMessages, signUpAdminSchema } from '../../../../../src/domains/auth/schema'
import { authFlowValidationError } from '../../../../../src/domains/auth/services/shared'

const VALID_INPUT = { title: 'Blog', name: 'Ada', email: 'ada@example.com', password: 'Password1234' }

function flowFailure(input: Record<string, unknown>): {
  messages: string[]
  messageKey: string | undefined
  message: string
} {
  const parsed = signUpAdminSchema.safeParse(input)
  if (parsed.success) {
    throw new Error('expected the sign-up schema to reject the input')
  }
  const failure = authFlowValidationError('auth.setup.error.formIncomplete', parsed.error.issues)
  return {
    messages: parsed.error.issues.map((issue) => issue.message),
    messageKey: failure.descriptor?.messageKey,
    message: failure.message,
  }
}

describe('authFlowValidationError', () => {
  it('surfaces the authored message of the first failing field', () => {
    const failure = flowFailure({ ...VALID_INPUT, title: '' })

    expect(failure.messages[0]).toBe(authValidationMessages.siteNameRequired)
    expect(failure.messageKey).toBe(authValidationMessages.siteNameRequired)
  })

  it("keeps the flow's own copy when only a Zod default issue failed", () => {
    const failure = flowFailure({ ...VALID_INPUT, locale: 'fr-FR' })

    expect(failure.messages[0]).toBe('validation.zod.invalidOption')
    expect(failure.messageKey).toBe('auth.setup.error.formIncomplete')
    expect(failure.message).toBe('Fill in the complete administrator account details.')
  })
})
