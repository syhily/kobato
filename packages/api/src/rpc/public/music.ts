import { musicGetInputSchema, musicGetOutputSchema } from '../../contracts/public/music'
import { defineQuery } from '../define-procedure'

export const musicContract = {
  get: defineQuery({ publicRead: true }).input(musicGetInputSchema).output(musicGetOutputSchema),
}
