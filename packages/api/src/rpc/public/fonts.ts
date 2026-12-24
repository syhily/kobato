import { embeddedFontInputSchema, embeddedFontOutputSchema } from '../../contracts/public/fonts'
import { defineQuery } from '../define-procedure'

export const fontsContract = {
  embedded: defineQuery({ publicRead: true }).input(embeddedFontInputSchema).output(embeddedFontOutputSchema),
}
