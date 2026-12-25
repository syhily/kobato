import z from 'zod'

export const contentRestoreResultDto = z.object({ success: z.boolean(), warning: z.string().trim().optional() })
