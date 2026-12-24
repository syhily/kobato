import {
  calendarImageInputSchema,
  calendarImageOutputSchema,
  imageResolveThumbhashInputSchema,
  imageResolveThumbhashOutputSchema,
  ogImageInputSchema,
  ogImageOutputSchema,
} from '@kobato/api/contracts/public/images'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const imagesContract = {
  resolveThumbhash: defineQuery({ access: 'public', publicRead: true })
    .input(imageResolveThumbhashInputSchema)
    .output(imageResolveThumbhashOutputSchema),
  og: defineQuery({ access: 'public', publicRead: true }).input(ogImageInputSchema).output(ogImageOutputSchema),
  calendar: defineQuery({ access: 'public', publicRead: true })
    .input(calendarImageInputSchema)
    .output(calendarImageOutputSchema),
}
