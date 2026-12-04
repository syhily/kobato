export async function stopScheduledJobsForTests(): Promise<void> {
  const { __resetSchedulerTaskStatesForTests, stopAllScheduledJobs } =
    await import('@kobato/server/infra/scheduler-utils')
  stopAllScheduledJobs()
  __resetSchedulerTaskStatesForTests()
}
