import {
  imageResolveThumbhashInputSchema,
  imageResolveThumbhashOutputSchema,
} from '@kobato/api/contracts/public/images'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const imagesContract = {
  resolveThumbhash: defineQuery({ access: 'public', publicRead: true })
    .input(imageResolveThumbhashInputSchema)
    .output(imageResolveThumbhashOutputSchema),
}
