import {
  webmentionPublicListOutputSchema,
  webmentionPublicListSchema,
  webmentionReceiveInputSchema,
  webmentionReceiveOutputSchema,
} from '@kobato/api/contracts/public/webmentions'
import { defineMutation, defineQuery } from '@kobato/api/rpc/define-procedure'

export const webmentionsContract = {
  list: defineQuery({ access: 'public', publicRead: true })
    .input(webmentionPublicListSchema)
    .output(webmentionPublicListOutputSchema),
  receive: defineMutation({ access: 'public', csrfExempt: true, installGateExempt: true })
    .input(webmentionReceiveInputSchema)
    .output(webmentionReceiveOutputSchema),
}
