import { drainInflightTracks } from '@kobato/server/domains/analytics/track'
import { drainAllTaskQueues, resetTaskQueues } from '@kobato/server/infra/task-queue-registry'
export async function drainRuntimeTasks(): Promise<void> {
  await drainInflightTracks()
  await drainAllTaskQueues()
  await drainInflightTracks()
  await drainAllTaskQueues()
}

export function resetRuntimeQueues(): void {
  resetTaskQueues()
}
