import { authFlowOutputSchema, passkeyAuthFinishInput } from '@kobato/api/contracts/account/auth'
import { passkeyAuthBeginInputSchema, passkeyAuthBeginOutputSchema } from '@kobato/api/contracts/account/passkey'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const passkeyContract = {
  authBegin: defineMutation().input(passkeyAuthBeginInputSchema).output(passkeyAuthBeginOutputSchema),
  authFinish: defineMutation().input(passkeyAuthFinishInput).output(authFlowOutputSchema),
}
