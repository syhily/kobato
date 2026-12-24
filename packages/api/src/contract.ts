import type { ContractRouteDeclarations } from './rpc/define-procedure'

import { accountContract } from './account-contract'
import { adminContract } from './admin-contract'
import { publicContract } from './public-contract'

export const apiContract = {
  public: publicContract,
  account: accountContract,
  admin: adminContract,
} satisfies ContractRouteDeclarations<{
  public: typeof publicContract
  account: typeof accountContract
  admin: typeof adminContract
}>
