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
  resolveThumbhash: defineQuery({ publicRead: true })
    .input(imageResolveThumbhashInputSchema)
    .output(imageResolveThumbhashOutputSchema),
  og: defineQuery({ publicRead: true }).input(ogImageInputSchema).output(ogImageOutputSchema),
  calendar: defineQuery({ publicRead: true }).input(calendarImageInputSchema).output(calendarImageOutputSchema),
}
