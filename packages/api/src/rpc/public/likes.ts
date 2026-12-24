import {
  likeDecreaseInput,
  likeDecreaseOutput,
  likeIncreaseInput,
  likeIncreaseOutput,
  likeValidateInput,
  likeValidateOutput,
} from '../../contracts/public/likes'
import { defineMutation, defineQuery } from '../define-procedure'

export const likesContract = {
  increase: defineMutation().input(likeIncreaseInput).output(likeIncreaseOutput),
  decrease: defineMutation().input(likeDecreaseInput).output(likeDecreaseOutput),
  validate: defineQuery().input(likeValidateInput).output(likeValidateOutput),
}
