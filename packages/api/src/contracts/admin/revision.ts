import { idString, isoDateTime, nullableIdString, optionalSafeBoolean } from '@kobato/api/contracts/primitives'
import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { verbatimStringSchema } from '@kobato/api/floor/utils/verbatim-string-schema'
import z from 'zod'

export const markdownHeadingDto = z.object({
  depth: z.int().min(1).max(6),
  slug: z.string().trim(),
  text: verbatimStringSchema,
})

export const adminRevisionDto = z.object({
  id: idString,
  revisionNo: z.int().nonnegative(),
  status: z.enum(['draft', 'published']),
  body: lexicalEditorStateSchema,
  imageSources: z.array(z.string().trim()),
  headings: z.array(markdownHeadingDto),
  authorId: nullableIdString,
  clientRevisionToken: z.string().trim(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})
export type AdminRevisionDto = z.output<typeof adminRevisionDto>

export const saveBodyInput = z.object({
  id: z.string().trim().min(1),
  body: lexicalEditorStateSchema,
  expectedClientRevisionToken: z.uuid().nullish(),
  force: optionalSafeBoolean,
  publishedAt: z.iso.datetime({ offset: true }).optional(),
})
export type SaveBodyInput = z.output<typeof saveBodyInput>

export const saveResultOutput = z.discriminatedUnion('status', [
  z.object({ status: z.literal('saved'), revision: adminRevisionDto, warning: z.string().trim().optional() }),
  z.object({
    status: z.literal('conflict'),
    latest: adminRevisionDto,
    expectedToken: z.string().trim(),
    warning: z.string().trim().optional(),
  }),
])
export type SaveBodyOutput = z.output<typeof saveResultOutput>
