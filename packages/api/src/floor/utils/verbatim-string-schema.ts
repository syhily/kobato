import z from 'zod'

// oxlint-disable-next-line zod/prefer-string-schema-with-trim -- verbatim wire copy: whitespace is significant
export const verbatimStringSchema = z.string()
export const optionalVerbatimStringSchema = z.optional(verbatimStringSchema)
export const nullableVerbatimStringSchema = z.nullable(verbatimStringSchema)
export const nullishVerbatimStringSchema = z.optional(nullableVerbatimStringSchema)
export const nonEmptyVerbatimStringSchema = verbatimStringSchema.min(1)
