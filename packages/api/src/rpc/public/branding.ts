import { brandingAssetInputSchema, brandingAssetOutputSchema } from '../../contracts/public/branding'
import { defineQuery } from '../define-procedure'

export const brandingContract = {
  asset: defineQuery({ publicRead: true, installGateExempt: true })
    .input(brandingAssetInputSchema)
    .output(brandingAssetOutputSchema),
}
