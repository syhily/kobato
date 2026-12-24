import { brandingAssetInputSchema, brandingAssetOutputSchema } from '@kobato/api/contracts/public/branding'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const brandingContract = {
  asset: defineQuery({ publicRead: true, installGateExempt: true })
    .input(brandingAssetInputSchema)
    .output(brandingAssetOutputSchema),
}
