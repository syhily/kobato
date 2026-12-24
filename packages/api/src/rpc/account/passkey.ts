import { authFlowOutputSchema, passkeyAuthFinishInput } from '../../contracts/account/auth'
import { passkeyAuthBeginInputSchema, passkeyAuthBeginOutputSchema } from '../../contracts/account/passkey'
import { defineMutation } from '../define-procedure'

export const passkeyContract = {
  authBegin: defineMutation().input(passkeyAuthBeginInputSchema).output(passkeyAuthBeginOutputSchema),
  authFinish: defineMutation().input(passkeyAuthFinishInput).output(authFlowOutputSchema),
}
