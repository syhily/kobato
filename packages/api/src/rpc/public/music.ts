import { musicGetInputSchema, musicGetOutputSchema } from '@kobato/api/contracts/public/music'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const musicContract = {
  get: defineQuery({ publicRead: true }).input(musicGetInputSchema).output(musicGetOutputSchema),
}
