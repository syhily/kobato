import { uploadImageMetadataSchema } from '@kobato/api/contracts/admin/images'
import { uploadFileFactsSchema } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const adminUploadKinds = z.enum(['image', 'font', 'canvasFont', 'branding', 'maxmind', 'backup'])
export type AdminUploadKind = z.output<typeof adminUploadKinds>

export const adminUploadCreateInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('image'), file: uploadFileFactsSchema, metadata: uploadImageMetadataSchema }),
  z.object({ kind: z.literal('font'), file: uploadFileFactsSchema, familyName: z.string().trim().min(1).max(100) }),
  z.object({ kind: z.literal('canvasFont'), file: uploadFileFactsSchema, slot: z.enum(['og', 'calendar']) }),
  z.object({ kind: z.literal('branding'), file: uploadFileFactsSchema, slot: z.string().trim() }),
  z.object({ kind: z.literal('maxmind'), file: uploadFileFactsSchema }),
  z.object({ kind: z.literal('backup'), file: uploadFileFactsSchema }),
])
export type AdminUploadCreateInput = z.output<typeof adminUploadCreateInput>
