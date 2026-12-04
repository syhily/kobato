import { fileSchema } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const MAXMIND_MAX_BYTES = 100 * 1024 * 1024

export const adminGeoipStatusInput = z.object({})
export type AdminGeoipStatusInput = z.output<typeof adminGeoipStatusInput>

export const adminGeoipStatusOutputDto = z.object({
  installed: z.boolean(),
  version: z.string().trim().nullable(),
  source: z.enum(['upload', 'remote']).nullable(),
  updatedAt: z.string().trim().nullable(),
})
export type AdminGeoipStatusOutput = z.output<typeof adminGeoipStatusOutputDto>

export const adminGeoipUpdateInput = z.object({})
export type AdminGeoipUpdateInput = z.output<typeof adminGeoipUpdateInput>

export const adminGeoipUpdateOutputDto = z.object({
  status: z.enum(['updated', 'up-to-date']),
  version: z.string().trim(),
  previousVersion: z.string().trim().nullable(),
})
export type AdminGeoipUpdateOutput = z.output<typeof adminGeoipUpdateOutputDto>

export const adminGeoipUploadInput = z.object({ file: fileSchema })
export type AdminGeoipUploadInput = z.output<typeof adminGeoipUploadInput>

export const adminGeoipUploadOutputDto = z.object({ size: z.int().nonnegative() })
export type AdminGeoipUploadOutput = z.output<typeof adminGeoipUploadOutputDto>
