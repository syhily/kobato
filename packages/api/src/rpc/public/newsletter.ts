import {
  newsletterConfirmSchema,
  newsletterOkOutputSchema,
  newsletterSubscribeSchema,
  newsletterUnsubscribeSchema,
} from '@kobato/api/contracts/public/newsletter'
import { defineMutation } from '@kobato/api/rpc/define-procedure'

export const newsletterContract = {
  subscribe: defineMutation({ access: 'public' }).input(newsletterSubscribeSchema).output(newsletterOkOutputSchema),
  confirm: defineMutation({ access: 'public' }).input(newsletterConfirmSchema).output(newsletterOkOutputSchema),
  unsubscribe: defineMutation({ access: 'public' }).input(newsletterUnsubscribeSchema).output(newsletterOkOutputSchema),
}
