import { jobHistoryInput, jobHistoryOutput, jobsListDto } from '../../contracts/admin/jobs'
import { defineQuery } from '../define-procedure'

export const adminJobsContract = {
  list: defineQuery().output(jobsListDto),
  history: defineQuery().input(jobHistoryInput).output(jobHistoryOutput),
}
