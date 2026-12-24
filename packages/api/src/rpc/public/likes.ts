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
  increase: defineMutation({ access: 'public' }).input(likeIncreaseInput).output(likeIncreaseOutput),
  decrease: defineMutation({ access: 'public' }).input(likeDecreaseInput).output(likeDecreaseOutput),
  validate: defineQuery({ access: 'public' }).input(likeValidateInput).output(likeValidateOutput),
}
