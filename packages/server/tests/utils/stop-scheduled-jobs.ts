export async function stopScheduledJobsForTests(): Promise<void> {
  const { clearSchedulerTaskStates, stopAllScheduledJobs } = await import('@kobato/server/infra/job-registry')
  stopAllScheduledJobs()
  clearSchedulerTaskStates()
}
