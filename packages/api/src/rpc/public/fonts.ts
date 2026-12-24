import { embeddedFontInputSchema, embeddedFontOutputSchema } from '../../contracts/public/fonts'
import { defineProcedure } from '../define-procedure'

export const fontsContract = {
  embedded: defineProcedure({ method: 'GET', path: '/fonts/embedded' }, { publicRead: true })
    .input(embeddedFontInputSchema)
    .output(embeddedFontOutputSchema),
}
