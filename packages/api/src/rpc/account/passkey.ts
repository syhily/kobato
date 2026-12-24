import { authFlowOutputSchema, passkeyAuthFinishInput } from '../../contracts/account/auth'
import { passkeyAuthBeginInputSchema, passkeyAuthBeginOutputSchema } from '../../contracts/account/passkey'
import { defineProcedure } from '../define-procedure'

export const passkeyContract = {
  authBegin: defineProcedure({ method: 'POST', path: '/passkey/auth-begin' })
    .input(passkeyAuthBeginInputSchema)
    .output(passkeyAuthBeginOutputSchema),
  authFinish: defineProcedure({ method: 'POST', path: '/passkey/auth-finish' })
    .input(passkeyAuthFinishInput)
    .output(authFlowOutputSchema),
}
