import { optionalErrorMessageDescriptorSchema, uploadFileFactsSchema } from '@kobato/api/contracts/primitives'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const BACKUP_FILE_MAX_BYTES = 500 * 1024 * 1024

export const setupStatusInput = z.object({})

export const setupStatusOutputSchema = z.object({
  setupTokenVerified: z.boolean(),
  csrfToken: z.string().trim().nullable(),
})

export const setupVerifyTokenInput = z.object({ token: z.string().trim() })

export const setupVerifyTokenOutputSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('verified') }),
  z.object({
    kind: z.literal('error'),
    message: verbatimStringSchema,
    descriptor: optionalErrorMessageDescriptorSchema,
    status: z.literal(429).optional(),
  }),
])
export type SetupVerifyTokenOutput = z.output<typeof setupVerifyTokenOutputSchema>
export type SetupVerifyTokenError = Extract<SetupVerifyTokenOutput, { kind: 'error' }>

export const setupInstallInput = z.object({
  title: z.string().trim(),
  name: z.string().trim(),
  email: z.string().trim(),
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a password keeps the exact bytes its owner typed
  password: z.string(),
  locale: z.string().trim().optional(),
})

export const setupRestoreInput = z.object({
  uploadId: z.uuid(),
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a passphrase keeps its exact bytes
  password: z.string().max(512).optional(),
})

export const setupRestoreOutputSchema = z.strictObject({ accepted: z.literal(true) })

export const setupUploadKinds = z.literal('setupBackup')

export const setupUploadCreateInput = z.object({ kind: setupUploadKinds, file: uploadFileFactsSchema })
export type SetupUploadCreateInput = z.output<typeof setupUploadCreateInput>
