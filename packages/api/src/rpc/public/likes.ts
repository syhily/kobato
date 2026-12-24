import {
  likeDecreaseInput,
  likeDecreaseOutput,
  likeIncreaseInput,
  likeIncreaseOutput,
  likeValidateInput,
  likeValidateOutput,
} from '@kobato/api/contracts/public/likes'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const likesContract = {
  increase: defineMutation().input(likeIncreaseInput).output(likeIncreaseOutput),
  decrease: defineMutation().input(likeDecreaseInput).output(likeDecreaseOutput),
  validate: defineQuery().input(likeValidateInput).output(likeValidateOutput),
}
