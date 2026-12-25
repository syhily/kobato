import { isoDateTime } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const FONT_MAX_BYTES = 60 * 1024 * 1024
export const CANVAS_FONT_MAX_BYTES = 60 * 1024 * 1024

const fontSlot = z.enum(['global', 'post', 'code'])
export type FontSlot = z.output<typeof fontSlot>

export const adminFontDto = z.object({
  id: z.uuid(),
  familyName: z.string().trim(),
  sourceName: z.string().trim(),
  hash: z.string().trim(),
  cssKey: z.string().trim(),
  storageDriver: z.enum(['s3', 'local']),
  chunkCount: z.int().nonnegative(),
  totalBytes: z.int().nonnegative(),
  etag: z.string().trim(),
  createdAt: isoDateTime,
})
export type AdminFontDto = z.output<typeof adminFontDto>

export const listFontsOutputDto = z.object({
  fonts: z.array(adminFontDto),
})

export const setFontSlotInputDto = z.object({
  slot: fontSlot,
  fontIds: z.array(z.uuid()).max(8),
})

export const adminFontsListInput = z.object({}).optional()

export const adminFontDeleteInput = z.object({ fontId: z.uuid() })

export const adminFontDeleteOutputDto = z.object({ font: adminFontDto })

export const adminFontSetSlotOutputDto = z.object({}).optional()

export const adminFontUploadInput = z.object({ uploadId: z.uuid() })

export const adminFontUploadOutputDto = z.object({ font: adminFontDto })

export const adminCanvasFontUploadInput = z.object({ uploadId: z.uuid() })

export const adminCanvasFontUploadOutputDto = z.object({
  slot: z.enum(['og', 'calendar']),
  size: z.int().nonnegative(),
})
export type AdminCanvasFontUploadOutput = z.output<typeof adminCanvasFontUploadOutputDto>
