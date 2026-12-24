import { mediaResourceOutputSchema } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const storageObjectInputSchema = z.object({
  path: z.string().trim().min(1).max(2000),
  ifNoneMatch: z.string().trim().optional(),
  range: z.string().trim().optional(),
  accept: z.string().trim().max(4000).optional(),
  search: z.string().trim().max(2000).optional(),
})
export type StorageObjectInput = z.input<typeof storageObjectInputSchema>

export const storageObjectOutputSchema = mediaResourceOutputSchema
export type StorageObjectOutput = z.output<typeof storageObjectOutputSchema>
