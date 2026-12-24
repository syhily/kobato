export async function stopScheduledJobsForTests(): Promise<void> {
  const { __resetSchedulerTaskStatesForTests, stopAllScheduledJobs } = await import('../../src/infra/job-registry')
  stopAllScheduledJobs()
  __resetSchedulerTaskStatesForTests()
}
