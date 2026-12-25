import { adminMailContract } from '@kobato/api/rpc/admin/mail'
import { implementForAccess } from '@kobato/server/http/orpc-base'
import { requireEmailEnv } from '@kobato/server/infra/email/env'
import { sendTestMail } from '@kobato/server/infra/email/sender'
import { ORPCError } from '@orpc/server'

const impl = implementForAccess(adminMailContract, 'admin')

const sendTest = impl.sendTest.handler(async ({ input, context }) => {
  const result = await sendTestMail(requireEmailEnv(context.settings, context.runtime.mail.resolveTransport), input.to)
  if (!result.ok) {
    if (result.reason === 'unconfigured') {
      throw new ORPCError('BAD_REQUEST', { message: result.message })
    }
    if (result.reason === 'upstream') {
      throw new ORPCError('BAD_GATEWAY', { message: result.message })
    }
    throw new ORPCError('INTERNAL_SERVER_ERROR', { message: result.message })
  }
  return { success: true }
})

export const adminMailRouter = impl.router({ sendTest })
