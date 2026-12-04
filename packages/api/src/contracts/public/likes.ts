import z from 'zod'

export const likeIncreaseInput = z.object({ key: z.string().trim() })
export type LikeIncreaseInput = z.output<typeof likeIncreaseInput>

export const likeIncreaseOutput = z.object({
  key: z.string().trim(),
  likes: z.int().nonnegative(),
  token: z.string().trim().optional(),
})
export type LikeIncreaseOutput = z.output<typeof likeIncreaseOutput>

export const likeDecreaseInput = z.object({ key: z.string().trim(), token: z.string().trim() })
export type LikeDecreaseInput = z.output<typeof likeDecreaseInput>

export const likeDecreaseOutput = z.object({
  key: z.string().trim(),
  likes: z.int().nonnegative(),
})
export type LikeDecreaseOutput = z.output<typeof likeDecreaseOutput>

export const likeValidateInput = z.object({ key: z.string().trim(), token: z.string().trim() })
export type LikeValidateInput = z.output<typeof likeValidateInput>

export const likeValidateOutput = z.object({ key: z.string().trim(), valid: z.boolean() })
export type LikeValidateOutput = z.output<typeof likeValidateOutput>
