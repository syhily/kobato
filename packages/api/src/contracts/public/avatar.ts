import z from 'zod'

export const avatarFindInputSchema = z.object({ email: z.email() })
export const avatarFindOutputSchema = z.object({ avatar: z.string().trim() })

export type FindAvatarOutput = z.output<typeof avatarFindOutputSchema>
