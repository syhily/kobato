import z from 'zod'

export const imageResolveThumbhashInputSchema = z.object({ src: z.string().trim().min(1).max(2000) })

export const imageResolveThumbhashOutputSchema = z.object({
  thumbhash: z.string().trim().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
})
