import z from 'zod'

import { resourceBinaryOkSchema, resourceNotModifiedSchema, optionalSafeBoolean } from '../primitives'

export const brandingAssetInputSchema = z.object({
  path: z.string().trim().max(2000),
  original: optionalSafeBoolean,
  ifNoneMatch: z.string().trim().optional(),
})
export type BrandingAssetInput = z.input<typeof brandingAssetInputSchema>

export const brandingAssetOutputSchema = z.union([resourceNotModifiedSchema, resourceBinaryOkSchema])
export type BrandingAssetOutput = z.output<typeof brandingAssetOutputSchema>
