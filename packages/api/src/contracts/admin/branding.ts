import { brandingObjectRef } from '@kobato/api/floor/settings/sections/assets'
import z from 'zod'

export const BRANDING_UPLOAD_MAX_BYTES = 2 * 1024 * 1024

export const adminBrandingClearInput = z.object({ slot: z.string().trim() })

export const adminBrandingClearOutputDto = z.object({ slot: z.string().trim(), success: z.boolean() })

export const adminBrandingUploadInput = z.object({ uploadId: z.uuid() })

export const adminBrandingUploadOutputDto = z.object({ slot: z.string().trim(), ref: brandingObjectRef })
