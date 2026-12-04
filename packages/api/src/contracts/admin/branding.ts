import { fileSchema } from '@kobato/api/contracts/primitives'
import { brandingObjectRef } from '@kobato/api/floor/settings/sections/assets'
import z from 'zod'

export const BRANDING_UPLOAD_MAX_BYTES = 2 * 1024 * 1024

export const adminBrandingClearInput = z.object({ slot: z.string().trim() })
export type AdminBrandingClearInput = z.output<typeof adminBrandingClearInput>

export const adminBrandingClearOutputDto = z.object({ slot: z.string().trim(), success: z.boolean() })
export type AdminBrandingClearOutput = z.output<typeof adminBrandingClearOutputDto>

export const adminBrandingUploadInput = z.object({ file: fileSchema, slot: z.string().trim() })
export type AdminBrandingUploadInput = z.output<typeof adminBrandingUploadInput>

export const adminBrandingUploadOutputDto = z.object({ slot: z.string().trim(), ref: brandingObjectRef })
export type AdminBrandingUploadOutput = z.output<typeof adminBrandingUploadOutputDto>
