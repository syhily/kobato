export {
  JobScheduler,
  MAX_TIMER_DELAY_MS,
  type JobDefinition,
  type JobHandle,
  type JobHistorySink,
  type JobRunContext,
  type ScheduledJobTask,
  type TaskLiveState,
} from '@kobato/server/infra/job-scheduler'

export {
  disposeAllTaskQueues,
  drainAllTaskQueues,
  getTaskQueue,
  initTaskQueues,
  pauseTaskQueues,
  registerTaskQueue,
  replayTaskQueueDeadLetters,
  requireTaskQueue,
  resetTaskQueues,
  resumeTaskQueues,
  type ManagedTaskQueue,
  type TaskQueueToken,
} from '@kobato/server/infra/task-queue-registry'

import { getProductionRuntime, requireProductionRuntime } from '@kobato/server/infra/runtime'

export function stopAllScheduledJobs(): void {
  getProductionRuntime()?.jobs.stopAll()
}

export function startAllRegisteredJobs(): void {
  requireProductionRuntime().jobs.startAll()
}

export function getSchedulerTaskState(taskKey: string): TaskLiveState | null {
  return getProductionRuntime()?.jobs.taskState(taskKey) ?? null
}

export function clearSchedulerTaskStates(): void {
  getProductionRuntime()?.jobs.clearTaskStates()
}

export function listRegisteredJobs(): {
  name: string
  taskKey: import('@kobato/api/contracts/admin/jobs').TaskKey | undefined
}[] {
  return requireProductionRuntime().jobs.list()
}
import type { TaskLiveState } from '@kobato/server/infra/job-scheduler'
