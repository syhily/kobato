import z from 'zod'

export const adminMailSendTestInput = z.object({ to: z.email() })

export const adminMailSendTestOutputDto = z.object({ success: z.boolean() })
