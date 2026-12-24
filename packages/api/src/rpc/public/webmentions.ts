import {
  webmentionPublicListOutputSchema,
  webmentionPublicListSchema,
  webmentionReceiveInputSchema,
  webmentionReceiveOutputSchema,
} from '../../contracts/public/webmentions'
import { defineMutation, defineQuery } from '../define-procedure'

export const webmentionsContract = {
  list: defineQuery({ publicRead: true }).input(webmentionPublicListSchema).output(webmentionPublicListOutputSchema),
  receive: defineMutation({ csrfExempt: true, installGateExempt: true })
    .input(webmentionReceiveInputSchema)
    .output(webmentionReceiveOutputSchema),
}
