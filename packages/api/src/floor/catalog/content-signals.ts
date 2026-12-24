import z from 'zod'

export const contentRedirectSignalSchema = z.object({
  kind: z.literal('redirect'),
  to: z.string().trim(),
  status: z.union([z.literal(301), z.literal(302)]),
})
export type ContentRedirectSignal = z.output<typeof contentRedirectSignalSchema>

export const contentNotModifiedSignalSchema = z.object({
  kind: z.literal('not-modified'),
  etag: z.string().trim(),
})
export type ContentNotModifiedSignal = z.output<typeof contentNotModifiedSignalSchema>

export type ContentSignal = ContentRedirectSignal | ContentNotModifiedSignal

export function isContentRedirectSignal(value: unknown): value is ContentRedirectSignal {
  return contentRedirectSignalSchema.validate(value)
}

export function isContentNotModifiedSignal(value: unknown): value is ContentNotModifiedSignal {
  return contentNotModifiedSignalSchema.validate(value)
}
