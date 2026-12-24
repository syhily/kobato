import { errorMessageDescriptorSchema } from '@kobato/api/contracts/primitives'
import z from 'zod'

export const updateCheckResultDto = z.object({
  currentVersion: z.string().trim(),
  latestVersion: z.string().trim(),
  tagName: z.string().trim(),
  htmlUrl: z.string().trim(),
  updateAvailable: z.boolean(),
  canSelfUpdate: z.boolean(),
  reasons: z.array(errorMessageDescriptorSchema),
})
export type UpdateCheckResult = z.output<typeof updateCheckResultDto>

export const updateJobStateDto = z.enum(['idle', 'downloading', 'verifying', 'swapping', 'restarting', 'failed'])
export type UpdateJobState = z.output<typeof updateJobStateDto>

export const updateJobStatusDto = z.object({
  state: updateJobStateDto,
  error: z.string().trim().optional(),
  targetVersion: z.string().trim().optional(),
})
export type UpdateJobStatus = z.output<typeof updateJobStatusDto>

export const adminUpdateApplyInput = z.object({})
export type AdminUpdateApplyInput = z.output<typeof adminUpdateApplyInput>

export const adminUpdateApplyOutputDto = z.object({ fromVersion: z.string().trim(), toVersion: z.string().trim() })
export type AdminUpdateApplyOutput = z.output<typeof adminUpdateApplyOutputDto>

export const adminUpdateCheckInput = z.object({})
export type AdminUpdateCheckInput = z.output<typeof adminUpdateCheckInput>

export const adminUpdateStatusInput = z.object({})
export type AdminUpdateStatusInput = z.output<typeof adminUpdateStatusInput>
