import { jobHistoryInput, jobHistoryOutput, jobsListDto } from '@kobato/api/contracts/admin/jobs'
import { defineQuery } from '@kobato/api/rpc/define-procedure'

export const adminJobsContract = {
  list: defineQuery({ access: 'admin' }).output(jobsListDto),
  history: defineQuery({ access: 'admin' }).input(jobHistoryInput).output(jobHistoryOutput),
}
