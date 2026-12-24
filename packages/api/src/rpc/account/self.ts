import {
  accountPasskeyDeleteInput,
  accountPasskeyListOutputSchema,
  accountPasskeyRegisterBeginInput,
  accountPasskeyRegisterBeginOutputSchema,
  accountPasskeyRegisterFinishInput,
} from '@kobato/api/contracts/account/passkey'
import {
  accountProfileOutputSchema,
  accountRevokeSessionInput,
  accountRevokeSessionOutputSchema,
  accountSessionsOutputSchema,
  accountSetLoginMethodInput,
  accountUpdatePasswordInput,
  accountUpdateProfileInput,
  accountUpdateProfileOutputSchema,
} from '@kobato/api/contracts/account/self'
import { successDto } from '@kobato/api/contracts/primitives'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const accountSelfContract = {
  profile: defineQuery({ access: 'authenticated' }).output(accountProfileOutputSchema),
  sessions: defineQuery({ access: 'authenticated' }).output(accountSessionsOutputSchema),
  updateProfile: defineMutation({ access: 'authenticated' })
    .input(accountUpdateProfileInput)
    .output(accountUpdateProfileOutputSchema),
  updatePassword: defineMutation({ access: 'authenticated' }).input(accountUpdatePasswordInput).output(successDto),
  revokeSession: defineMutation({ access: 'authenticated' })
    .input(accountRevokeSessionInput)
    .output(accountRevokeSessionOutputSchema),
  passkeyList: defineQuery({ access: 'authenticated' }).output(accountPasskeyListOutputSchema),
  passkeyRegisterBegin: defineMutation({ access: 'authenticated' })
    .input(accountPasskeyRegisterBeginInput)
    .output(accountPasskeyRegisterBeginOutputSchema),
  passkeyRegisterFinish: defineMutation({ access: 'authenticated' })
    .input(accountPasskeyRegisterFinishInput)
    .output(successDto),
  passkeyDelete: defineMutation({ access: 'authenticated' }).input(accountPasskeyDeleteInput).output(successDto),
  setLoginMethod: defineMutation({ access: 'authenticated' }).input(accountSetLoginMethodInput).output(successDto),
}
