import { embeddedFontInputSchema, embeddedFontOutputSchema } from '@kobato/api/contracts/public/fonts'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const fontsContract = {
  embedded: defineQuery({ access: 'public', publicRead: true })
    .input(embeddedFontInputSchema)
    .output(embeddedFontOutputSchema),
}
