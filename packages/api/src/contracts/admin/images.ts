import { idString, isoDateTime, nullableIdString } from '@kobato/api/contracts/primitives'
import z from 'zod'

const optionalNote = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .transform((value) => (value === undefined || value === '' ? undefined : value))

export const uploadImageMetadataSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('generic'),
    note: optionalNote,
  }),
  z.object({
    kind: z.literal('category'),
    slug: z.string().trim().min(1).max(80),
    note: optionalNote,
  }),
  z.object({
    kind: z.literal('friend'),
    host: z.string().trim().min(1).max(253),
    note: optionalNote,
  }),
])

export type UploadImageMetadata = z.output<typeof uploadImageMetadataSchema>
type WithoutUploadNote<T> = T extends unknown ? Omit<T, 'note'> : never
export type UploadKind = WithoutUploadNote<UploadImageMetadata>

export const adminImagesListInput = z.object({
  q: z.string().trim().optional(),
  kind: z.enum(['generic', 'category', 'friend', 'all']).optional(),
  offset: z.number().optional(),
  limit: z.number().optional(),
})
export type AdminImagesListInput = z.output<typeof adminImagesListInput>

export const adminImageIdInput = z.object({ id: z.string().trim().min(1) })
export type AdminImageIdInput = z.output<typeof adminImageIdInput>

export const adminImageNoteInput = z.object({ id: z.string().trim().min(1), note: z.string().trim().nullish() })
export type AdminImageNoteInput = z.output<typeof adminImageNoteInput>

export const adminImageUploadInput = z.object({
  // oxlint-disable-next-line zod/no-dynamic-schema-value -- Blob is a platform global, not an import
  file: z.instanceof(Blob),
  metadata: uploadImageMetadataSchema,
})
export type AdminImageUploadInput = z.output<typeof adminImageUploadInput>

export const adminImageDto = z.object({
  id: idString,
  kind: z.enum(['generic', 'category', 'friend']),
  storagePath: z.string().trim(),
  publicUrl: z.string().trim(),
  mimeType: z.string().trim(),
  width: z.int().nonnegative(),
  height: z.int().nonnegative(),
  byteSize: z.int().nonnegative(),
  thumbhash: z.string().trim().nullable(),
  uploaderId: nullableIdString,
  uploaderName: z.string().trim().nullable(),
  note: z.string().trim().nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})
export type AdminImageDto = z.output<typeof adminImageDto>

export const listImagesOutputDto = z.object({
  images: z.array(adminImageDto),
  total: z.int().nonnegative(),
  hasMore: z.boolean(),
})
export type ListImagesOutput = z.output<typeof listImagesOutputDto>

export const adminImageMutationOutputDto = z.object({ image: adminImageDto })
export type AdminImageMutationOutput = z.output<typeof adminImageMutationOutputDto>
