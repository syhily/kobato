import z from 'zod'

export const githubAvatarOutputSchema = z.object({ avatar: z.string().trim() })

export const githubReleaseOutputSchema = z.object({
  tagName: z.string().trim(),
  htmlUrl: z.string().trim(),
  name: z.string().trim(),
  publishedAt: z.string().trim(),
})
