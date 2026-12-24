import {
  resourceBinaryOkSchema,
  resourceNotModifiedSchema,
  optionalSafeBoolean,
} from '@kobato/api/contracts/primitives'
import z from 'zod'

export const brandingAssetInputSchema = z.object({
  path: z.string().trim().max(2000),
  original: optionalSafeBoolean,
  ifNoneMatch: z.string().trim().optional(),
})
export type BrandingAssetInput = z.input<typeof brandingAssetInputSchema>

export const brandingAssetOutputSchema = z.union([resourceNotModifiedSchema, resourceBinaryOkSchema])
export type BrandingAssetOutput = z.output<typeof brandingAssetOutputSchema>
