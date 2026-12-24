import { jobHistoryInput, jobHistoryOutput, jobsListDto } from '@kobato/api/contracts/admin/jobs'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminJobsContract = {
  list: defineQuery().output(jobsListDto),
  history: defineQuery().input(jobHistoryInput).output(jobHistoryOutput),
}
