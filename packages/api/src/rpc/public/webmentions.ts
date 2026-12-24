import {
  webmentionPublicListOutputSchema,
  webmentionPublicListSchema,
  webmentionReceiveInputSchema,
  webmentionReceiveOutputSchema,
} from '@kobato/api/contracts/public/webmentions'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const webmentionsContract = {
  list: defineQuery({ publicRead: true }).input(webmentionPublicListSchema).output(webmentionPublicListOutputSchema),
  receive: defineMutation({ csrfExempt: true, installGateExempt: true })
    .input(webmentionReceiveInputSchema)
    .output(webmentionReceiveOutputSchema),
}
