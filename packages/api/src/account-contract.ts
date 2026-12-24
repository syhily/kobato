import { accountAuthContract } from './rpc/account/auth'
import { commentsAuthedContract } from './rpc/account/comments'
import { passkeyContract } from './rpc/account/passkey'
import { accountSelfContract } from './rpc/account/self'
import { accountSetupContract } from './rpc/account/setup'

export const accountContract = {
  ...accountSelfContract,
  auth: accountAuthContract,
  setup: accountSetupContract,
  comments: commentsAuthedContract,
  passkey: passkeyContract,
}
