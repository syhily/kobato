import { idString, isoDateTime, safeBoolean } from '@kobato/api/contracts/primitives'
import { lexicalEditorStateSchema } from '@kobato/api/floor/lexical/schema'
import { z } from 'zod'

export const markdownHeadingDto = z.object({
  depth: z.number().int().min(1).max(6),
  slug: z.string(),
  text: z.string(),
})

export const adminRevisionDto = z.object({
  id: idString,
  revisionNo: z.number().int().nonnegative(),
  status: z.enum(['draft', 'published']),
  body: lexicalEditorStateSchema,
  imageSources: z.array(z.string()),
  headings: z.array(markdownHeadingDto),
  authorId: idString.nullable(),
  clientRevisionToken: z.string(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
})
export type AdminRevisionDto = z.infer<typeof adminRevisionDto>

export const saveBodyInput = z.object({
  id: z.string().min(1),
  body: lexicalEditorStateSchema,
  expectedClientRevisionToken: z.uuid().nullable().optional(),
  force: safeBoolean().optional(),
  publishedAt: z.iso.datetime({ offset: true }).optional(),
})
export type SaveBodyInput = z.infer<typeof saveBodyInput>

export const saveResultOutput = z.discriminatedUnion('status', [
  z.object({ status: z.literal('saved'), revision: adminRevisionDto, warning: z.string().optional() }),
  z.object({
    status: z.literal('conflict'),
    latest: adminRevisionDto,
    expectedToken: z.string(),
    warning: z.string().optional(),
  }),
])
export type SaveBodyOutput = z.infer<typeof saveResultOutput>
