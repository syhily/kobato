import { brandingAssetInputSchema, brandingAssetOutputSchema } from '../../contracts/public/branding'
import { defineProcedure } from '../define-procedure'

export const brandingContract = {
  asset: defineProcedure({ method: 'GET', path: '/branding/asset' }, { publicRead: true, installGateExempt: true })
    .input(brandingAssetInputSchema)
    .output(brandingAssetOutputSchema),
}
