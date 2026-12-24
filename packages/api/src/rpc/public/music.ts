import { musicGetInputSchema, musicGetOutputSchema } from '../../contracts/public/music'
import { defineProcedure } from '../define-procedure'

export const musicContract = {
  get: defineProcedure({ method: 'GET', path: '/music/get' }, { publicRead: true })
    .input(musicGetInputSchema)
    .output(musicGetOutputSchema),
}
