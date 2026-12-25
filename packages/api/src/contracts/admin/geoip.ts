import z from 'zod'

export const MAXMIND_MAX_BYTES = 100 * 1024 * 1024

export const adminGeoipStatusInput = z.object({})

export const adminGeoipStatusOutputDto = z.object({
  installed: z.boolean(),
  version: z.string().trim().nullable(),
  source: z.enum(['upload', 'remote']).nullable(),
  updatedAt: z.string().trim().nullable(),
})

export const adminGeoipUpdateInput = z.object({})

export const adminGeoipUpdateOutputDto = z.object({
  status: z.enum(['updated', 'up-to-date']),
  version: z.string().trim(),
  previousVersion: z.string().trim().nullable(),
})

export const adminGeoipUploadInput = z.object({ uploadId: z.uuid() })

export const adminGeoipUploadOutputDto = z.object({ size: z.int().nonnegative() })
