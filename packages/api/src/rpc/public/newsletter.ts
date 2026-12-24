import {
  newsletterConfirmSchema,
  newsletterOkOutputSchema,
  newsletterSubscribeSchema,
  newsletterUnsubscribeSchema,
} from '../../contracts/public/newsletter'
import { defineMutation } from '../define-procedure'

export const newsletterContract = {
  subscribe: defineMutation().input(newsletterSubscribeSchema).output(newsletterOkOutputSchema),
  confirm: defineMutation().input(newsletterConfirmSchema).output(newsletterOkOutputSchema),
  unsubscribe: defineMutation().input(newsletterUnsubscribeSchema).output(newsletterOkOutputSchema),
}
