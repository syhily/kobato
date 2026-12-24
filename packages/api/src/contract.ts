import { accountContract } from './account-contract'
import { adminContract } from './admin-contract'
import { publicContract } from './public-contract'

export const apiContract = {
  public: publicContract,
  account: accountContract,
  admin: adminContract,
}

export type ApiContract = typeof apiContract
