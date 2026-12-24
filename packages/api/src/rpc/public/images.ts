import {
  calendarImageInputSchema,
  calendarImageOutputSchema,
  imageResolveThumbhashInputSchema,
  imageResolveThumbhashOutputSchema,
  ogImageInputSchema,
  ogImageOutputSchema,
} from '../../contracts/public/images'
import { defineQuery } from '../define-procedure'

export const imagesContract = {
  resolveThumbhash: defineQuery({ publicRead: true })
    .input(imageResolveThumbhashInputSchema)
    .output(imageResolveThumbhashOutputSchema),
  og: defineQuery({ publicRead: true }).input(ogImageInputSchema).output(ogImageOutputSchema),
  calendar: defineQuery({ publicRead: true }).input(calendarImageInputSchema).output(calendarImageOutputSchema),
}
