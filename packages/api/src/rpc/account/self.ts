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
  profile: defineQuery().output(accountProfileOutputSchema),
  sessions: defineQuery().output(accountSessionsOutputSchema),
  updateProfile: defineMutation().input(accountUpdateProfileInput).output(accountUpdateProfileOutputSchema),
  updatePassword: defineMutation().input(accountUpdatePasswordInput).output(successDto),
  revokeSession: defineMutation().input(accountRevokeSessionInput).output(accountRevokeSessionOutputSchema),
  passkeyList: defineQuery().output(accountPasskeyListOutputSchema),
  passkeyRegisterBegin: defineMutation()
    .input(accountPasskeyRegisterBeginInput)
    .output(accountPasskeyRegisterBeginOutputSchema),
  passkeyRegisterFinish: defineMutation().input(accountPasskeyRegisterFinishInput).output(successDto),
  passkeyDelete: defineMutation().input(accountPasskeyDeleteInput).output(successDto),
  setLoginMethod: defineMutation().input(accountSetLoginMethodInput).output(successDto),
}
