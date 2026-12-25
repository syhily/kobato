import { getProductionRuntime } from '@kobato/server/infra/runtime'

export async function stopScheduledJobsForTests(): Promise<void> {
  getProductionRuntime()?.jobs.stopAll()
}
